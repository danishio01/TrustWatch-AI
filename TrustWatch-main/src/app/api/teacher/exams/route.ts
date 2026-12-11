import { NextResponse } from "next/server";
import {
  AttemptStatus,
  EvaluationStatus,
  QuestionType,
  UserRole,
} from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { createExamSchema } from "@/lib/validations/exams";
import {
  computeExamLifecycleStage,
  createTeacherExam,
} from "@/server/services/exam-service";
import { handleApiError } from "@/lib/http/api-error";

export async function GET() {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) {
    return errorResponse!;
  }

  const rawExams = await prisma.examination.findMany({
    where: { teacherId: session.user.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      code: true,
      title: true,
      description: true,
      status: true,
      durationMinutes: true,
      startsAt: true,
      endsAt: true,
      totalMarks: true,
      resultsPublished: true,
      evaluationJobStatus: true,
      questions: {
        select: { id: true, type: true },
      },
      attempts: {
        select: {
          id: true,
          status: true,
          answers: {
            select: {
              questionId: true,
              evaluation: { select: { status: true, finalScore: true } },
            },
          },
        },
      },
      _count: {
        select: {
          questions: true,
          attempts: true,
        },
      },
    },
  });

  const now = new Date();
  const exams = rawExams.map((exam) => {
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
      now,
    });

    return {
      id: exam.id,
      code: exam.code,
      title: exam.title,
      description: exam.description,
      status: exam.status,
      durationMinutes: exam.durationMinutes,
      startsAt: exam.startsAt,
      endsAt: exam.endsAt,
      totalMarks: exam.totalMarks,
      resultsPublished: exam.resultsPublished,
      evaluationJobStatus: exam.evaluationJobStatus,
      lifecycleStage,
      activeAttemptCount,
      submittedCount: submittedAttempts.length,
      subjectiveQuestionCount: subjectiveQs.length,
      evaluatedStudentsCount,
      pendingStudentsCount: Math.max(
        0,
        submittedAttempts.length - evaluatedStudentsCount
      ),
      _count: exam._count,
    };
  });

  return NextResponse.json({ exams });
}

export async function POST(request: Request) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) {
    return errorResponse!;
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = createExamSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Validation failed.",
          issues: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const exam = await createTeacherExam(session.user.id, parsed.data);
    return NextResponse.json({ exam }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "Unable to create examination.");
  }
}
