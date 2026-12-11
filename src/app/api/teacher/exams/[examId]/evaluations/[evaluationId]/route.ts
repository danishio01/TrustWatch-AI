import { NextResponse } from "next/server";
import { EvaluationStatus, UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { teacherReviewSchema } from "@/lib/validations/evaluation";

export async function PATCH(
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
  if (evaluation.answer.attempt.examination.resultsPublished) {
    return NextResponse.json(
      {
        error:
          "Results are already published. Use the audited post-publication amendment workflow.",
      },
      { status: 409 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = teacherReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid review payload." },
      { status: 400 }
    );
  }

  const maxMarks = evaluation.answer.question.maxMarks;
  const computedScore = parsed.data.criteriaMarks?.length
    ? Number(
        parsed.data.criteriaMarks
          .reduce((acc, c) => acc + c.awardedMarks, 0)
          .toFixed(2)
      )
    : parsed.data.finalScore;

  if (computedScore > maxMarks) {
    return NextResponse.json(
      { error: `Final score cannot exceed question max marks (${maxMarks}).` },
      { status: 400 }
    );
  }

  const attemptId = evaluation.answer.attempt.id;
  const action = parsed.data.action;

  const updated = await prisma.$transaction(async (tx) => {
    const rev = await tx.evaluation.update({
      where: { id: evaluationId },
      data: {
        finalScore: computedScore,
        teacherNotes: parsed.data.teacherNotes ?? evaluation.teacherNotes,
        ...(parsed.data.aiFeedback !== undefined
          ? { aiFeedback: parsed.data.aiFeedback }
          : {}),
        ...(parsed.data.criteriaMarks
          ? { rubricBreakdown: parsed.data.criteriaMarks }
          : {}),
        evaluatorId: session.user.id,
        needsHumanReview: action === "REOPEN",
        status:
          action === "APPROVE"
            ? EvaluationStatus.REVIEWED
            : EvaluationStatus.AI_GRADED,
        approvedAt: action === "APPROVE" ? new Date() : null,
      },
    });

    const attemptAnswers = await tx.studentAnswer.findMany({
      where: { attemptId },
      include: { evaluation: true },
    });

    const totalScore = attemptAnswers.reduce((sum, ans) => {
      if (ans.autoScore !== null) return sum + ans.autoScore;
      const isFinalized =
        ans.evaluation &&
        (ans.evaluation.status === EvaluationStatus.REVIEWED ||
          ans.evaluation.status === EvaluationStatus.AMENDED) &&
        ans.evaluation.finalScore !== null;
      return sum + (isFinalized ? (ans.evaluation?.finalScore ?? 0) : 0);
    }, 0);

    await tx.examinationAttempt.update({
      where: { id: attemptId },
      data: { totalScore: Number(totalScore.toFixed(2)) },
    });

    await tx.auditLog.create({
      data: {
        actorId: session.user.id,
        action: `EVALUATION_${action}`,
        targetType: "Evaluation",
        targetId: evaluationId,
        metadata: {
          examId,
          attemptId,
          finalScore: computedScore,
          aiScore: evaluation.aiScore,
        },
      },
    });

    return { evaluation: rev, attemptTotalScore: totalScore };
  });

  return NextResponse.json(updated);
}
