import "server-only";
import {
  AttemptStatus,
  EventSeverity,
  InterventionAction,
  Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { calculateSuspicionScore } from "@/lib/proctoring/suspicion-scoring";
import { publishRealtimeMessage } from "@/lib/redis/client";
import type { ProctoringEventDTO } from "@/lib/validations/proctoring";
import { ServiceError } from "./exam-service";

export async function ingestProctoringEvent(
  studentId: string,
  input: ProctoringEventDTO
) {
  const limit = checkRateLimit(`incident:${input.attemptId}`, 60, 60_000);
  if (!limit.allowed) {
    throw new ServiceError("Incident rate limit exceeded.", 429);
  }

  const attempt = await prisma.examinationAttempt.findUnique({
    where: { id: input.attemptId },
    select: {
      id: true,
      studentId: true,
      examinationId: true,
      status: true,
    },
  });

  if (!attempt) {
    throw new ServiceError("Examination attempt not found.", 404);
  }
  if (attempt.studentId !== studentId) {
    throw new ServiceError(
      "Forbidden: cannot submit incidents for another student's attempt.",
      403
    );
  }
  if (
    attempt.status !== AttemptStatus.IN_PROGRESS &&
    attempt.status !== AttemptStatus.PAUSED
  ) {
    throw new ServiceError(
      `Attempt is ${attempt.status}; incidents are no longer accepted.`,
      409
    );
  }

  // Idempotent deduplication via unique clientEventId
  const existing = await prisma.proctoringEvent.findUnique({
    where: { clientEventId: input.eventId },
  });

  if (existing) {
    const score = await prisma.suspicionScore.findUnique({
      where: { attemptId: attempt.id },
    });
    return { deduplicated: true, event: existing, suspicionScore: score };
  }

  const occurredAt = new Date(input.timestamp);
  let createdEvent;
  try {
    createdEvent = await prisma.proctoringEvent.create({
      data: {
        attemptId: attempt.id,
        clientEventId: input.eventId,
        type: input.type,
        severity: input.severity as EventSeverity,
        durationMs: input.durationMs ?? null,
        confidence: input.confidence ?? null,
        metadata: {
          ...input.metadata,
          ...(input.isSimulated ? { isSimulated: true } : {}),
        },
        occurredAt: Number.isNaN(occurredAt.getTime())
          ? new Date()
          : occurredAt,
        serverReceivedAt: new Date(),
      },
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const raceExisting = await prisma.proctoringEvent.findUnique({
        where: { clientEventId: input.eventId },
      });
      const score = await prisma.suspicionScore.findUnique({
        where: { attemptId: attempt.id },
      });
      return {
        deduplicated: true,
        event: raceExisting,
        suspicionScore: score,
      };
    }
    throw err;
  }

  const allEvents = await prisma.proctoringEvent.findMany({
    where: { attemptId: attempt.id },
    select: {
      id: true,
      type: true,
      severity: true,
      durationMs: true,
      confidence: true,
      occurredAt: true,
    },
  });

  const computed = calculateSuspicionScore(allEvents);

  const [suspicion] = await prisma.$transaction([
    prisma.suspicionScore.upsert({
      where: { attemptId: attempt.id },
      update: {
        score: computed.score,
        riskLevel: computed.riskLevel,
        eventCount: computed.eventCount,
        algorithmVersion: computed.algorithmVersion,
        calculationDetails: computed.calculationDetails,
        lastEventAt: createdEvent.serverReceivedAt,
      },
      create: {
        attemptId: attempt.id,
        score: computed.score,
        riskLevel: computed.riskLevel,
        eventCount: computed.eventCount,
        algorithmVersion: computed.algorithmVersion,
        calculationDetails: computed.calculationDetails,
        lastEventAt: createdEvent.serverReceivedAt,
      },
    }),
    prisma.examinationAttempt.update({
      where: { id: attempt.id },
      data: { riskLevel: computed.riskLevel },
    }),
  ]);

  await publishRealtimeMessage({
    type: "INCIDENT_INGESTED",
    examId: attempt.examinationId,
    attemptId: attempt.id,
    event: createdEvent,
    suspicionScore: suspicion,
  });

  return {
    deduplicated: false,
    event: createdEvent,
    suspicionScore: suspicion,
  };
}

export async function executeTeacherIntervention(
  teacherId: string,
  examId: string,
  attemptId: string,
  input: {
    action: InterventionAction;
    reason: string;
    idempotencyKey?: string;
  }
) {
  const exam = await prisma.examination.findUnique({
    where: { id: examId },
    select: { id: true, teacherId: true },
  });
  if (!exam) {
    throw new ServiceError("Examination not found.", 404);
  }
  if (exam.teacherId !== teacherId) {
    throw new ServiceError(
      "Forbidden: you are not authorized to intervene in this examination.",
      403
    );
  }

  if (input.idempotencyKey) {
    const existing = await prisma.intervention.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) {
      return { deduplicated: true, intervention: existing };
    }
  }

  const attempt = await prisma.examinationAttempt.findFirst({
    where: { id: attemptId, examinationId: examId },
  });
  if (!attempt) {
    throw new ServiceError("Examination attempt not found.", 404);
  }

  let nextStatus: AttemptStatus | undefined;
  if (input.action === InterventionAction.PAUSE) {
    if (attempt.status !== AttemptStatus.IN_PROGRESS) {
      throw new ServiceError(
        `Cannot pause attempt in ${attempt.status} state.`,
        409
      );
    }
    nextStatus = AttemptStatus.PAUSED;
  } else if (input.action === InterventionAction.RESUME) {
    if (attempt.status !== AttemptStatus.PAUSED) {
      throw new ServiceError(
        `Cannot resume attempt in ${attempt.status} state.`,
        409
      );
    }
    nextStatus = AttemptStatus.IN_PROGRESS;
  } else if (input.action === InterventionAction.FORCE_SUBMIT) {
    if (
      attempt.status !== AttemptStatus.IN_PROGRESS &&
      attempt.status !== AttemptStatus.PAUSED
    ) {
      throw new ServiceError(
        `Cannot terminate attempt in ${attempt.status} state.`,
        409
      );
    }
    nextStatus = AttemptStatus.FORCE_SUBMITTED;
  } else if (
    attempt.status === AttemptStatus.SUBMITTED ||
    attempt.status === AttemptStatus.FORCE_SUBMITTED
  ) {
    throw new ServiceError(
      "Cannot warn a student after their attempt is submitted.",
      409
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const intervention = await tx.intervention.create({
      data: {
        attemptId: attempt.id,
        teacherId,
        action: input.action,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey ?? null,
      },
    });

    const updatedAttempt = nextStatus
      ? await tx.examinationAttempt.update({
          where: { id: attempt.id },
          data: {
            status: nextStatus,
            ...(nextStatus === AttemptStatus.FORCE_SUBMITTED
              ? { submittedAt: new Date() }
              : {}),
          },
        })
      : attempt;

    await tx.auditLog.create({
      data: {
        actorId: teacherId,
        action: `INTERVENTION_${input.action}`,
        targetType: "ExaminationAttempt",
        targetId: attempt.id,
        metadata: { examId, reason: input.reason },
      },
    });

    return { intervention, attemptStatus: updatedAttempt.status };
  });

  await publishRealtimeMessage({
    type: "INTERVENTION_ISSUED",
    examId,
    attemptId: attempt.id,
    intervention: result.intervention,
    attemptStatus: result.attemptStatus,
  });

  return { deduplicated: false, ...result };
}

export async function getTeacherMonitoringSnapshot(
  teacherId: string,
  examId: string
) {
  const exam = await prisma.examination.findUnique({
    where: { id: examId },
    select: {
      id: true,
      code: true,
      title: true,
      status: true,
      teacherId: true,
      durationMinutes: true,
      startsAt: true,
      endsAt: true,
    },
  });

  if (!exam) {
    throw new ServiceError("Examination not found.", 404);
  }
  if (exam.teacherId !== teacherId) {
    throw new ServiceError(
      "Forbidden: you are not authorized to monitor this examination.",
      403
    );
  }

  const attempts = await prisma.examinationAttempt.findMany({
    where: { examinationId: examId },
    include: {
      student: {
        select: {
          id: true,
          name: true,
          email: true,
          studentProfile: { select: { usn: true } },
        },
      },
      suspicionScore: true,
      proctoringEvents: {
        orderBy: { serverReceivedAt: "desc" },
        take: 30,
      },
      interventions: {
        orderBy: { createdAt: "desc" },
        take: 15,
      },
    },
  });

  const sorted = [...attempts].sort(
    (a, b) => (b.suspicionScore?.score ?? 0) - (a.suspicionScore?.score ?? 0)
  );

  return { exam, attempts: sorted };
}
