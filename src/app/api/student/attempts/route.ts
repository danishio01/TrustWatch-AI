import { NextResponse } from "next/server";
import { EvaluationStatus, UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";

export async function GET() {
  const { session, errorResponse } = await requireApiSession([UserRole.STUDENT]);
  if (errorResponse || !session) {
    return errorResponse!;
  }

  const attempts = await prisma.examinationAttempt.findMany({
    where: { studentId: session.user.id },
    orderBy: { createdAt: "desc" },
    include: {
      examination: {
        select: {
          id: true,
          code: true,
          title: true,
          resultsPublished: true,
          totalMarks: true,
        },
      },
      answers: {
        select: {
          evaluation: {
            select: { status: true },
          },
        },
      },
    },
  });

  const safeAttempts = attempts.map((attempt) => {
    const evals = attempt.answers.filter((a) => a.evaluation);
    let evaluationStatus: "PUBLISHED" | "GRADED_PENDING_RELEASE" | "PENDING" =
      "PENDING";

    if (attempt.examination.resultsPublished) {
      evaluationStatus = "PUBLISHED";
    } else if (
      evals.length > 0 &&
      evals.every((a) => a.evaluation?.status === EvaluationStatus.REVIEWED)
    ) {
      evaluationStatus = "GRADED_PENDING_RELEASE";
    }

    return {
      id: attempt.id,
      status: attempt.status,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      evaluationStatus,
      totalScore: attempt.examination.resultsPublished
        ? attempt.totalScore
        : null,
      examination: attempt.examination,
    };
  });

  return NextResponse.json({ attempts: safeAttempts });
}
