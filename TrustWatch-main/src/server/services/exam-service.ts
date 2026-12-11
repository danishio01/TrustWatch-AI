import "server-only";
import {
  AttemptStatus,
  EvaluationStatus,
  ExamStatus,
  QuestionType,
  Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { publishRealtimeMessage } from "@/lib/redis/client";
import type {
  CreateExamInput,
  QuestionInput,
  SaveAnswerInput,
} from "@/lib/validations/exams";

export class ServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400
  ) {
    super(message);
  }
}

const VALID_EXAM_TRANSITIONS: Record<ExamStatus, ExamStatus[]> = {
  DRAFT: [ExamStatus.PUBLISHED, ExamStatus.ARCHIVED],
  SCHEDULED: [ExamStatus.PUBLISHED, ExamStatus.IN_PROGRESS, ExamStatus.ARCHIVED],
  PUBLISHED: [
    ExamStatus.IN_PROGRESS,
    ExamStatus.UNDER_REVIEW,
    ExamStatus.COMPLETED,
    ExamStatus.ARCHIVED,
  ],
  LIVE: [ExamStatus.UNDER_REVIEW, ExamStatus.COMPLETED],
  IN_PROGRESS: [ExamStatus.UNDER_REVIEW, ExamStatus.COMPLETED],
  UNDER_REVIEW: [ExamStatus.COMPLETED],
  COMPLETED: [ExamStatus.ARCHIVED],
  ARCHIVED: [],
};

async function getOwnedExam(examId: string, teacherId: string) {
  const exam = await prisma.examination.findUnique({
    where: { id: examId },
    include: {
      _count: { select: { attempts: true, questions: true } },
    },
  });
  if (!exam) {
    throw new ServiceError("Examination not found.", 404);
  }
  if (exam.teacherId !== teacherId) {
    throw new ServiceError("Forbidden: you do not own this examination.", 403);
  }
  return exam;
}

export async function createTeacherExam(
  teacherId: string,
  input: CreateExamInput
) {
  const exam = await prisma.examination.create({
    data: {
      code: input.code.toUpperCase(),
      title: input.title,
      description: input.description,
      instructions: input.instructions,
      teacherId,
      durationMinutes: input.durationMinutes,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      totalMarks: input.totalMarks ?? 0,
      status: ExamStatus.DRAFT,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: teacherId,
      action: "EXAM_CREATED",
      targetType: "Examination",
      targetId: exam.id,
      metadata: { code: exam.code },
    },
  });

  return exam;
}

export async function updateTeacherExam(
  examId: string,
  teacherId: string,
  input: Partial<CreateExamInput>
) {
  const existing = await getOwnedExam(examId, teacherId);
  if (existing.status !== ExamStatus.DRAFT) {
    throw new ServiceError(
      "Published or completed examinations cannot be edited.",
      409
    );
  }

  const startsAt = input.startsAt ?? existing.startsAt;
  const endsAt = input.endsAt ?? existing.endsAt;
  if (endsAt <= startsAt) {
    throw new ServiceError("End time must be after start time.", 400);
  }

  return prisma.examination.update({
    where: { id: examId },
    data: {
      ...(input.code ? { code: input.code.toUpperCase() } : {}),
      ...(input.title ? { title: input.title } : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      ...(input.instructions !== undefined
        ? { instructions: input.instructions }
        : {}),
      ...(input.durationMinutes ? { durationMinutes: input.durationMinutes } : {}),
      startsAt,
      endsAt,
    },
  });
}

export async function transitionExamStatus(
  examId: string,
  teacherId: string,
  nextStatus: ExamStatus
) {
  const exam = await getOwnedExam(examId, teacherId);
  const allowed = VALID_EXAM_TRANSITIONS[exam.status] ?? [];
  if (!allowed.includes(nextStatus)) {
    throw new ServiceError(
      `Invalid status transition from ${exam.status} to ${nextStatus}.`,
      409
    );
  }

  if (nextStatus === ExamStatus.PUBLISHED) {
    const questions = await prisma.question.findMany({
      where: { examinationId: examId },
      select: { maxMarks: true },
    });
    if (questions.length === 0) {
      throw new ServiceError(
        "Add at least one question before publishing.",
        400
      );
    }
    const sumMarks = Math.round(
      questions.reduce((acc, q) => acc + q.maxMarks, 0)
    );

    const updated = await prisma.examination.update({
      where: { id: examId },
      data: {
        status: ExamStatus.PUBLISHED,
        totalMarks: sumMarks,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: teacherId,
        action: "EXAM_PUBLISHED",
        targetType: "Examination",
        targetId: examId,
        metadata: { totalMarks: sumMarks, questionCount: questions.length },
      },
    });

    return updated;
  }

  const updated = await prisma.examination.update({
    where: { id: examId },
    data: {
      status: nextStatus,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: teacherId,
      action: `EXAM_STATUS_${nextStatus}`,
      targetType: "Examination",
      targetId: examId,
    },
  });

  return updated;
}

export type ExamLifecycleStage =
  | "DRAFT"
  | "SCHEDULED"
  | "LIVE"
  | "AWAITING_EVALUATION"
  | "EVALUATION_IN_PROGRESS"
  | "EVALUATION_COMPLETED"
  | "RESULTS_PUBLISHED";

export function computeExamLifecycleStage(params: {
  status: ExamStatus;
  startsAt: Date;
  endsAt: Date;
  resultsPublished: boolean;
  evaluationJobStatus: string;
  submittedCount: number;
  evaluatedStudentsCount: number;
  reviewedSlots: number;
  now?: Date;
}): ExamLifecycleStage {
  const now = params.now ?? new Date();
  if (params.resultsPublished) {
    return "RESULTS_PUBLISHED";
  }
  if (params.status === ExamStatus.DRAFT) {
    return "DRAFT";
  }
  if (params.status === ExamStatus.COMPLETED) {
    if (
      params.evaluationJobStatus === "COMPLETED" ||
      (params.submittedCount > 0 &&
        params.evaluatedStudentsCount === params.submittedCount)
    ) {
      return "EVALUATION_COMPLETED";
    }
    if (params.reviewedSlots > 0 || params.evaluatedStudentsCount > 0) {
      return "EVALUATION_IN_PROGRESS";
    }
    return "AWAITING_EVALUATION";
  }
  if (now >= params.startsAt && now <= params.endsAt) {
    return "LIVE";
  }
  return "SCHEDULED";
}

export async function markExamCompleted(
  examId: string,
  teacherId: string,
  options?: { forceEarlyCompletion?: boolean }
) {
  const exam = await getOwnedExam(examId, teacherId);

  if (exam.status === ExamStatus.DRAFT) {
    throw new ServiceError(
      "Draft examinations cannot be marked completed. Publish the examination first.",
      409
    );
  }
  if (exam.status === ExamStatus.COMPLETED) {
    throw new ServiceError("Examination is already marked as completed.", 409);
  }
  if (exam.status === ExamStatus.ARCHIVED) {
    throw new ServiceError("Archived examinations cannot be modified.", 409);
  }

  const activeAttempts = await prisma.examinationAttempt.count({
    where: {
      examinationId: examId,
      status: { in: [AttemptStatus.IN_PROGRESS, AttemptStatus.PAUSED] },
    },
  });

  if (activeAttempts > 0 && !options?.forceEarlyCompletion) {
    throw new ServiceError(
      `${activeAttempts} student(s) are currently taking this examination. Confirm early completion to stop new attempts and transition to evaluation.`,
      409
    );
  }

  const updated = await prisma.examination.update({
    where: { id: examId },
    data: { status: ExamStatus.COMPLETED },
  });

  await prisma.auditLog.create({
    data: {
      actorId: teacherId,
      action: "EXAM_MARKED_COMPLETED",
      targetType: "Examination",
      targetId: examId,
      metadata: {
        previousStatus: exam.status,
        activeAttemptsAtCompletion: activeAttempts,
        earlyTerminationConfirmed: Boolean(options?.forceEarlyCompletion),
      },
    },
  });

  return { exam: updated, activeAttempts };
}

export async function publishExamResults(examId: string, teacherId: string) {
  await getOwnedExam(examId, teacherId);

  const [submittedAttempts, subjectiveQuestionCount, finalizedEvaluations] =
    await Promise.all([
      prisma.examinationAttempt.count({
        where: {
          examinationId: examId,
          status: {
            in: [AttemptStatus.SUBMITTED, AttemptStatus.FORCE_SUBMITTED],
          },
        },
      }),
      prisma.question.count({
        where: {
          examinationId: examId,
          type: { in: [QuestionType.SHORT_ANSWER, QuestionType.DESCRIPTIVE] },
        },
      }),
      prisma.evaluation.count({
        where: {
          status: { in: [EvaluationStatus.REVIEWED, EvaluationStatus.AMENDED] },
          finalScore: { not: null },
          answer: {
            attempt: {
              examinationId: examId,
              status: {
                in: [AttemptStatus.SUBMITTED, AttemptStatus.FORCE_SUBMITTED],
              },
            },
            question: {
              type: { in: [QuestionType.SHORT_ANSWER, QuestionType.DESCRIPTIVE] },
            },
          },
        },
      }),
    ]);

  const requiredEvaluations = submittedAttempts * subjectiveQuestionCount;
  if (finalizedEvaluations < requiredEvaluations) {
    const remaining = requiredEvaluations - finalizedEvaluations;
    throw new ServiceError(
      `Cannot publish results: ${remaining} descriptive/short-answer response(s) are still awaiting teacher evaluation.`,
      409
    );
  }

  const updated = await prisma.examination.update({
    where: { id: examId },
    data: { resultsPublished: true },
  });

  await prisma.auditLog.create({
    data: {
      actorId: teacherId,
      action: "EXAM_RESULTS_PUBLISHED",
      targetType: "Examination",
      targetId: examId,
    },
  });

  return updated;
}

export async function getTeacherExamDetail(examId: string, teacherId: string) {
  await getOwnedExam(examId, teacherId);
  const exam = await prisma.examination.findUnique({
    where: { id: examId },
    include: {
      questions: {
        orderBy: { order: "asc" },
        include: {
          options: { orderBy: { order: "asc" } },
          rubric: true,
        },
      },
      attempts: {
        orderBy: { startedAt: "desc" },
        select: {
          id: true,
          studentId: true,
          status: true,
          startedAt: true,
          submittedAt: true,
          totalScore: true,
          riskLevel: true,
          student: {
            select: {
              id: true,
              name: true,
              email: true,
              studentProfile: { select: { usn: true } },
            },
          },
          answers: {
            select: {
              questionId: true,
              evaluation: { select: { status: true, finalScore: true } },
            },
          },
        },
      },
      _count: { select: { attempts: true } },
    },
  });

  if (!exam) return null;

  const subjectiveQs = exam.questions.filter(
    (q) =>
      q.type === QuestionType.SHORT_ANSWER ||
      q.type === QuestionType.DESCRIPTIVE
  );
  const activeAttemptCount = exam.attempts.filter(
    (a) =>
      a.status === AttemptStatus.IN_PROGRESS ||
      a.status === AttemptStatus.PAUSED
  ).length;
  const submittedAttempts = exam.attempts.filter(
    (a) =>
      a.status === AttemptStatus.SUBMITTED ||
      a.status === AttemptStatus.FORCE_SUBMITTED
  );

  let evaluatedStudentsCount = 0;
  let reviewedSlots = 0;
  for (const att of submittedAttempts) {
    if (subjectiveQs.length === 0) {
      evaluatedStudentsCount += 1;
      continue;
    }
    const evMap = new Map(att.answers.map((a) => [a.questionId, a.evaluation]));
    let done = true;
    for (const q of subjectiveQs) {
      const ev = evMap.get(q.id);
      if (
        ev &&
        (ev.status === EvaluationStatus.REVIEWED ||
          ev.status === EvaluationStatus.AMENDED) &&
        ev.finalScore !== null
      ) {
        reviewedSlots += 1;
      } else {
        done = false;
      }
    }
    if (done) evaluatedStudentsCount += 1;
  }

  const lifecycleStage = computeExamLifecycleStage({
    status: exam.status,
    startsAt: exam.startsAt,
    endsAt: exam.endsAt,
    resultsPublished: exam.resultsPublished,
    evaluationJobStatus: exam.evaluationJobStatus,
    submittedCount: submittedAttempts.length,
    evaluatedStudentsCount,
    reviewedSlots,
  });

  return {
    ...exam,
    lifecycleStage,
    activeAttemptCount,
    submittedCount: submittedAttempts.length,
    evaluatedStudentsCount,
    pendingStudentsCount: Math.max(
      0,
      submittedAttempts.length - evaluatedStudentsCount
    ),
  };
}

async function syncExamTotalMarks(tx: Prisma.TransactionClient, examId: string) {
  const questions = await tx.question.findMany({
    where: { examinationId: examId },
    select: { maxMarks: true },
  });
  const totalMarks = Math.round(
    questions.reduce((acc, q) => acc + q.maxMarks, 0)
  );
  await tx.examination.update({
    where: { id: examId },
    data: { totalMarks },
  });
}

export async function addTeacherQuestion(
  examId: string,
  teacherId: string,
  input: QuestionInput
) {
  const exam = await getOwnedExam(examId, teacherId);
  if (exam.status !== ExamStatus.DRAFT) {
    throw new ServiceError(
      "Questions can only be added while the examination is in DRAFT state.",
      409
    );
  }

  return prisma.$transaction(async (tx) => {
    const count = await tx.question.count({ where: { examinationId: examId } });
    const created = await tx.question.create({
      data: {
        examinationId: examId,
        type: input.type as QuestionType,
        prompt: input.prompt,
        maxMarks: input.maxMarks,
        difficulty: input.difficulty,
        explanation: input.explanation,
        order: count + 1,
        ...(input.options && input.options.length > 0
          ? {
              options: {
                create: input.options.map((opt, idx) => ({
                  label: opt.label,
                  text: opt.text,
                  isCorrect: opt.isCorrect,
                  order: idx + 1,
                })),
              },
            }
          : {}),
        ...(input.rubric
          ? {
              rubric: {
                create: {
                  criteria: input.rubric.criteria,
                  sampleAnswer: input.rubric.sampleAnswer,
                },
              },
            }
          : {}),
      },
      include: {
        options: { orderBy: { order: "asc" } },
        rubric: true,
      },
    });

    await syncExamTotalMarks(tx, examId);
    return created;
  });
}

export async function updateTeacherQuestion(
  examId: string,
  questionId: string,
  teacherId: string,
  input: QuestionInput
) {
  const exam = await getOwnedExam(examId, teacherId);
  if (exam.status !== ExamStatus.DRAFT) {
    throw new ServiceError(
      "Questions cannot be modified after the examination is published.",
      409
    );
  }

  const question = await prisma.question.findFirst({
    where: { id: questionId, examinationId: examId },
  });
  if (!question) {
    throw new ServiceError("Question not found.", 404);
  }

  return prisma.$transaction(async (tx) => {
    await tx.questionOption.deleteMany({ where: { questionId } });
    await tx.evaluationRubric.deleteMany({ where: { questionId } });

    const updated = await tx.question.update({
      where: { id: questionId },
      data: {
        type: input.type as QuestionType,
        prompt: input.prompt,
        maxMarks: input.maxMarks,
        difficulty: input.difficulty,
        explanation: input.explanation,
        ...(input.options && input.options.length > 0
          ? {
              options: {
                create: input.options.map((opt, idx) => ({
                  label: opt.label,
                  text: opt.text,
                  isCorrect: opt.isCorrect,
                  order: idx + 1,
                })),
              },
            }
          : {}),
        ...(input.rubric
          ? {
              rubric: {
                create: {
                  criteria: input.rubric.criteria,
                  sampleAnswer: input.rubric.sampleAnswer,
                },
              },
            }
          : {}),
      },
      include: {
        options: { orderBy: { order: "asc" } },
        rubric: true,
      },
    });

    await syncExamTotalMarks(tx, examId);
    return updated;
  });
}

export async function deleteTeacherQuestion(
  examId: string,
  questionId: string,
  teacherId: string
) {
  const exam = await getOwnedExam(examId, teacherId);
  if (exam.status !== ExamStatus.DRAFT) {
    throw new ServiceError(
      "Questions cannot be deleted after the examination is published.",
      409
    );
  }

  const question = await prisma.question.findFirst({
    where: { id: questionId, examinationId: examId },
  });
  if (!question) {
    throw new ServiceError("Question not found.", 404);
  }

  await prisma.$transaction(async (tx) => {
    await tx.question.delete({ where: { id: questionId } });
    await syncExamTotalMarks(tx, examId);
  });
}

// ==========================================
// STUDENT EXAMINATION LIFECYCLE
// ==========================================

export async function listStudentExams(studentId: string) {
  const now = new Date();
  const exams = await prisma.examination.findMany({
    where: {
      status: {
        in: [
          ExamStatus.PUBLISHED,
          ExamStatus.SCHEDULED,
          ExamStatus.LIVE,
          ExamStatus.IN_PROGRESS,
          ExamStatus.UNDER_REVIEW,
          ExamStatus.COMPLETED,
        ],
      },
    },
    orderBy: { startsAt: "asc" },
    select: {
      id: true,
      code: true,
      title: true,
      description: true,
      instructions: true,
      durationMinutes: true,
      startsAt: true,
      endsAt: true,
      status: true,
      totalMarks: true,
      resultsPublished: true,
      teacher: { select: { name: true } },
      _count: { select: { questions: true } },
      attempts: {
        where: { studentId },
        select: {
          id: true,
          status: true,
          startedAt: true,
          submittedAt: true,
          totalScore: true,
        },
      },
    },
  });

  const mapped = exams.map((exam) => {
    const attempt = exam.attempts[0] ?? null;
    const isAttemptDone =
      attempt?.status === AttemptStatus.SUBMITTED ||
      attempt?.status === AttemptStatus.FORCE_SUBMITTED;

    let availability: "AVAILABLE" | "UPCOMING" | "COMPLETED" | "CLOSED" =
      "UPCOMING";
    let category: "ONGOING" | "UPCOMING" | "COMPLETED" | "MISSED" = "UPCOMING";

    if (isAttemptDone || exam.status === ExamStatus.COMPLETED) {
      availability = "COMPLETED";
      category = "COMPLETED";
    } else if (now < exam.startsAt) {
      availability = "UPCOMING";
      category = "UPCOMING";
    } else if (now <= exam.endsAt) {
      availability = "AVAILABLE";
      category = "ONGOING";
    } else {
      availability = "CLOSED";
      category = "MISSED";
    }

    return {
      id: exam.id,
      code: exam.code,
      title: exam.title,
      description: exam.description,
      instructions: exam.instructions,
      durationMinutes: exam.durationMinutes,
      startsAt: exam.startsAt,
      endsAt: exam.endsAt,
      status: exam.status,
      totalMarks: exam.totalMarks,
      resultsPublished: exam.resultsPublished,
      teacherName: exam.teacher.name,
      questionCount: exam._count.questions,
      availability,
      category,
      canJoin: category === "ONGOING",
      isNextExam: false,
      attempt: attempt
        ? {
            id: attempt.id,
            status: attempt.status,
            startedAt: attempt.startedAt,
            submittedAt: attempt.submittedAt,
            totalScore: exam.resultsPublished ? attempt.totalScore : null,
          }
        : null,
    };
  });

  // Sort eligible ONGOING and UPCOMING by startsAt ascending; COMPLETED and MISSED by startsAt descending
  const ongoing = mapped
    .filter((e) => e.category === "ONGOING")
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const upcoming = mapped
    .filter((e) => e.category === "UPCOMING")
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const completed = mapped
    .filter((e) => e.category === "COMPLETED")
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());
  const missed = mapped
    .filter((e) => e.category === "MISSED")
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());

  // Next Examination: earliest eligible ongoing or upcoming exam by startsAt ascending
  const eligibleByStart = [...ongoing, ...upcoming].sort(
    (a, b) => a.startsAt.getTime() - b.startsAt.getTime()
  );
  const nextExamId = eligibleByStart[0]?.id ?? null;

  const ordered = [...ongoing, ...upcoming, ...completed, ...missed].map(
    (e) => ({
      ...e,
      isNextExam: e.id === nextExamId,
    })
  );

  return ordered;
}

export async function getStudentDashboardExams(studentId: string) {
  const exams = await listStudentExams(studentId);
  const nextExam = exams.find((e) => e.isNextExam) ?? null;
  const ongoing = exams.filter((e) => e.category === "ONGOING");
  const upcoming = exams.filter((e) => e.category === "UPCOMING");
  const completed = exams.filter((e) => e.category === "COMPLETED");
  const missed = exams.filter((e) => e.category === "MISSED");

  return {
    exams,
    nextExam,
    ongoing,
    upcoming,
    completed,
    missed,
  };
}

function computeAttemptExpiry(
  startedAt: Date,
  durationMinutes: number,
  examEndsAt: Date
): Date {
  const byDuration = new Date(
    startedAt.getTime() + durationMinutes * 60 * 1000
  );
  return byDuration < examEndsAt ? byDuration : examEndsAt;
}

export async function startOrResumeStudentAttempt(
  examId: string,
  studentId: string
) {
  const now = new Date();
  const exam = await prisma.examination.findUnique({
    where: { id: examId },
    include: {
      questions: {
        orderBy: { order: "asc" },
        select: {
          id: true,
          type: true,
          prompt: true,
          maxMarks: true,
          difficulty: true,
          order: true,
          options: {
            orderBy: { order: "asc" },
            select: {
              id: true,
              label: true,
              text: true,
              order: true,
              // NEVER include isCorrect!
            },
          },
        },
      },
    },
  });

  if (!exam) {
    throw new ServiceError("Examination not found.", 404);
  }

  const startableStatuses: ExamStatus[] = [
    ExamStatus.PUBLISHED,
    ExamStatus.SCHEDULED,
    ExamStatus.LIVE,
    ExamStatus.IN_PROGRESS,
  ];

  if (!startableStatuses.includes(exam.status)) {
    throw new ServiceError("This examination is not open for attempts.", 403);
  }

  let attempt = await prisma.examinationAttempt.findUnique({
    where: {
      examinationId_studentId: { examinationId: examId, studentId },
    },
    include: {
      answers: {
        select: {
          questionId: true,
          selectedOptionId: true,
          selectedOptionIds: true,
          textResponse: true,
          updatedAt: true,
        },
      },
    },
  });

  if (
    attempt &&
    (attempt.status === AttemptStatus.SUBMITTED ||
      attempt.status === AttemptStatus.FORCE_SUBMITTED)
  ) {
    throw new ServiceError(
      "You have already submitted this examination.",
      409
    );
  }

  if (!attempt) {
    if (now < exam.startsAt) {
      throw new ServiceError("This examination has not started yet.", 403);
    }
    if (now > exam.endsAt) {
      throw new ServiceError("The examination window has closed.", 403);
    }

    let createdNow = false;
    try {
      attempt = await prisma.examinationAttempt.upsert({
        where: {
          examinationId_studentId: { examinationId: examId, studentId },
        },
        update: {},
        create: {
          examinationId: examId,
          studentId,
          status: AttemptStatus.IN_PROGRESS,
          startedAt: now,
        },
        include: {
          answers: {
            select: {
              questionId: true,
              selectedOptionId: true,
              selectedOptionIds: true,
              textResponse: true,
              updatedAt: true,
            },
          },
        },
      });
      createdNow = attempt.startedAt?.getTime() === now.getTime();
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        attempt = await prisma.examinationAttempt.findUnique({
          where: {
            examinationId_studentId: { examinationId: examId, studentId },
          },
          include: {
            answers: {
              select: {
                questionId: true,
                selectedOptionId: true,
                selectedOptionIds: true,
                textResponse: true,
                updatedAt: true,
              },
            },
          },
        });
      } else {
        throw err;
      }
    }

    if (!attempt) {
      throw new ServiceError("Unable to initialize examination attempt.", 500);
    }

    if (
      attempt.status === AttemptStatus.SUBMITTED ||
      attempt.status === AttemptStatus.FORCE_SUBMITTED
    ) {
      throw new ServiceError(
        "You have already submitted this examination.",
        409
      );
    }

    if (createdNow) {
      await prisma.auditLog.create({
        data: {
          actorId: studentId,
          action: "ATTEMPT_STARTED",
          targetType: "ExaminationAttempt",
          targetId: attempt.id,
          metadata: { examId },
        },
      });
    }
  } else if (attempt.status === AttemptStatus.NOT_STARTED) {
    attempt = await prisma.examinationAttempt.update({
      where: { id: attempt.id },
      data: { status: AttemptStatus.IN_PROGRESS, startedAt: now },
      include: {
        answers: {
          select: {
            questionId: true,
            selectedOptionId: true,
            selectedOptionIds: true,
            textResponse: true,
            updatedAt: true,
          },
        },
      },
    });
  }

  const startedAt = attempt.startedAt ?? now;
  const expiresAt = computeAttemptExpiry(
    startedAt,
    exam.durationMinutes,
    exam.endsAt
  );

  // Publish attempt presence for teacher live monitoring console
  const studentInfo = await prisma.user.findUnique({
    where: { id: studentId },
    select: {
      id: true,
      name: true,
      email: true,
      studentProfile: { select: { usn: true } },
    },
  });
  const latestIntervention = await prisma.intervention.findFirst({
    where: { attemptId: attempt.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, action: true, reason: true, createdAt: true },
  });

  if (studentInfo) {
    try {
      await publishRealtimeMessage({
        type: "ATTEMPT_STARTED",
        examId,
        attempt: {
          id: attempt.id,
          status: attempt.status,
          riskLevel: attempt.riskLevel,
          student: studentInfo,
          suspicionScore: null,
          proctoringEvents: [],
          interventions: latestIntervention ? [latestIntervention] : [],
        },
      });
    } catch (err) {
      console.warn(
        "Non-fatal: failed to publish ATTEMPT_STARTED realtime event",
        err
      );
    }
  }

  return {
    attempt: {
      id: attempt.id,
      status: attempt.status,
      startedAt,
      expiresAt,
      serverNow: now,
      latestIntervention,
    },
    exam: {
      id: exam.id,
      code: exam.code,
      title: exam.title,
      instructions: exam.instructions,
      durationMinutes: exam.durationMinutes,
      totalMarks: exam.totalMarks,
      questions: exam.questions,
    },
    answers: attempt.answers,
  };
}

export async function saveStudentAnswer(
  examId: string,
  studentId: string,
  input: SaveAnswerInput
) {
  const now = new Date();
  const attempt = await prisma.examinationAttempt.findUnique({
    where: {
      examinationId_studentId: { examinationId: examId, studentId },
    },
    include: {
      examination: {
        select: { durationMinutes: true, endsAt: true },
      },
    },
  });

  if (!attempt || attempt.studentId !== studentId) {
    throw new ServiceError("Examination attempt not found.", 404);
  }
  if (attempt.status !== AttemptStatus.IN_PROGRESS) {
    throw new ServiceError(
      `Cannot save answers when attempt status is ${attempt.status}.`,
      409
    );
  }

  const expiresAt = computeAttemptExpiry(
    attempt.startedAt ?? now,
    attempt.examination.durationMinutes,
    attempt.examination.endsAt
  );
  // 15s grace window for in-flight autosave requests
  if (now.getTime() > expiresAt.getTime() + 15_000) {
    throw new ServiceError("Examination timer has expired.", 409);
  }

  const question = await prisma.question.findFirst({
    where: { id: input.questionId, examinationId: examId },
    include: { options: { select: { id: true } } },
  });
  if (!question) {
    throw new ServiceError("Question does not belong to this examination.", 400);
  }

  const validOptionIds = new Set(question.options.map((o) => o.id));
  if (input.selectedOptionId && !validOptionIds.has(input.selectedOptionId)) {
    throw new ServiceError("Invalid option selected.", 400);
  }
  const filteredOptionIds = (input.selectedOptionIds ?? []).filter((id) =>
    validOptionIds.has(id)
  );

  const saved = await prisma.studentAnswer.upsert({
    where: {
      attemptId_questionId: {
        attemptId: attempt.id,
        questionId: input.questionId,
      },
    },
    update: {
      selectedOptionId: input.selectedOptionId ?? null,
      selectedOptionIds: filteredOptionIds,
      textResponse: input.textResponse ?? null,
    },
    create: {
      attemptId: attempt.id,
      questionId: input.questionId,
      selectedOptionId: input.selectedOptionId ?? null,
      selectedOptionIds: filteredOptionIds,
      textResponse: input.textResponse ?? null,
    },
  });

  return {
    questionId: saved.questionId,
    updatedAt: saved.updatedAt,
  };
}

export async function submitStudentAttempt(
  examId: string,
  studentId: string,
  autoSubmitted = false
) {
  const now = new Date();
  const attempt = await prisma.examinationAttempt.findUnique({
    where: {
      examinationId_studentId: { examinationId: examId, studentId },
    },
    include: {
      examination: {
        include: {
          questions: {
            include: { options: true },
          },
        },
      },
      answers: true,
    },
  });

  if (!attempt || attempt.studentId !== studentId) {
    throw new ServiceError("Examination attempt not found.", 404);
  }

  if (
    attempt.status === AttemptStatus.SUBMITTED ||
    attempt.status === AttemptStatus.FORCE_SUBMITTED
  ) {
    return {
      attemptId: attempt.id,
      status: attempt.status,
      submittedAt: attempt.submittedAt,
      alreadySubmitted: true,
    };
  }
  if (attempt.status === AttemptStatus.PAUSED && !autoSubmitted) {
    throw new ServiceError(
      "Examination is currently paused by the proctor. Wait for resume before submitting.",
      409
    );
  }

  const answerByQ = new Map(attempt.answers.map((a) => [a.questionId, a]));

  const result = await prisma.$transaction(async (tx) => {
    let objectiveScore = 0;

    for (const q of attempt.examination.questions) {
      const ans = answerByQ.get(q.id);
      if (!ans) continue;

      if (q.type === QuestionType.MCQ) {
        const correctOpt = q.options.find((o) => o.isCorrect);
        const earned =
          correctOpt && ans.selectedOptionId === correctOpt.id ? q.maxMarks : 0;
        objectiveScore += earned;
        await tx.studentAnswer.update({
          where: { id: ans.id },
          data: { autoScore: earned },
        });
      } else if (q.type === QuestionType.MULTI_SELECT) {
        const correctIds = q.options
          .filter((o) => o.isCorrect)
          .map((o) => o.id)
          .sort();
        const chosenIds = [...ans.selectedOptionIds].sort();
        const exactMatch =
          correctIds.length > 0 &&
          correctIds.length === chosenIds.length &&
          correctIds.every((id, idx) => id === chosenIds[idx]);
        const earned = exactMatch ? q.maxMarks : 0;
        objectiveScore += earned;
        await tx.studentAnswer.update({
          where: { id: ans.id },
          data: { autoScore: earned },
        });
      }
    }

    const updated = await tx.examinationAttempt.update({
      where: { id: attempt.id },
      data: {
        status: AttemptStatus.SUBMITTED,
        submittedAt: now,
        totalScore: objectiveScore,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: studentId,
        action: autoSubmitted ? "ATTEMPT_AUTO_SUBMITTED" : "ATTEMPT_SUBMITTED",
        targetType: "ExaminationAttempt",
        targetId: attempt.id,
        metadata: { examId, objectiveScore },
      },
    });

    return updated;
  });

  await publishRealtimeMessage({
    type: "ATTEMPT_SUBMITTED",
    examId,
    attemptId: result.id,
    attemptStatus: result.status,
  });

  return {
    attemptId: result.id,
    status: result.status,
    submittedAt: result.submittedAt,
    alreadySubmitted: false,
  };
}
