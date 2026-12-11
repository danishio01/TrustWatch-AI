import { NextResponse } from "next/server";
import { EvaluationStatus, UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { amendmentSchema } from "@/lib/validations/evaluation";

export async function POST(
  request: Request,
  context: { params: Promise<{ examId: string; evaluationId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  const { examId, evaluationId } = await context.params;
  const evaluation = await prisma.evaluation.findUnique({
    where: { id: evaluationId },
    include: {
      answer: {
        include: {
          question: { select: { maxMarks: true } },
          attempt: {
            include: {
              examination: {
                select: { id: true, teacherId: true, resultsPublished: true },
              },
            },
          },
        },
      },
    },
  });

  if (!evaluation || evaluation.answer.attempt.examination.id !== examId) {
    return NextResponse.json(
      { error: "Evaluation record not found." },
      { status: 404 }
    );
  }
  if (evaluation.answer.attempt.examination.teacherId !== session.user.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  if (!evaluation.answer.attempt.examination.resultsPublished) {
    return NextResponse.json(
      { error: "Results are not published yet; use standard review." },
      { status: 409 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = amendmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Invalid amendment payload.",
      },
      { status: 400 }
    );
  }

  const maxMarks = evaluation.answer.question.maxMarks;
  if (parsed.data.correctedScore > maxMarks) {
    return NextResponse.json(
      { error: `Corrected score cannot exceed max marks (${maxMarks}).` },
      { status: 400 }
    );
  }

  const originalScore = evaluation.finalScore ?? evaluation.aiScore ?? 0;
  const attemptId = evaluation.answer.attempt.id;

  const updated = await prisma.$transaction(async (tx) => {
    const amendment = await tx.evaluationAmendment.create({
      data: {
        evaluationId,
        amendedById: session.user.id,
        originalScore,
        correctedScore: parsed.data.correctedScore,
        reason: parsed.data.reason,
      },
    });

    const rev = await tx.evaluation.update({
      where: { id: evaluationId },
      data: {
        finalScore: parsed.data.correctedScore,
        teacherNotes: parsed.data.teacherNotes ?? evaluation.teacherNotes,
        evaluatorId: session.user.id,
        status: EvaluationStatus.AMENDED,
      },
    });

    const attemptAnswers = await tx.studentAnswer.findMany({
      where: { attemptId },
      include: { evaluation: true },
    });

    const totalScore = attemptAnswers.reduce((sum, ans) => {
      if (ans.autoScore !== null) return sum + ans.autoScore;
      const subj = ans.evaluation?.finalScore ?? ans.evaluation?.aiScore ?? 0;
      return sum + subj;
    }, 0);

    await tx.examinationAttempt.update({
      where: { id: attemptId },
      data: { totalScore: Number(totalScore.toFixed(2)) },
    });

    await tx.auditLog.create({
      data: {
        actorId: session.user.id,
        action: "EVALUATION_AMENDED",
        targetType: "Evaluation",
        targetId: evaluationId,
        metadata: {
          examId,
          attemptId,
          originalScore,
          correctedScore: parsed.data.correctedScore,
          reason: parsed.data.reason,
        },
      },
    });

    return {
      amendment,
      evaluation: rev,
      attemptTotalScore: Number(totalScore.toFixed(2)),
    };
  });

  return NextResponse.json(updated, { status: 201 });
}
