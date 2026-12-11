import { NextResponse } from "next/server";
import { EvaluationStatus, UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/http/api-error";

export async function GET(request: Request) {
  const { session, errorResponse } = await requireApiSession([UserRole.STUDENT]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const url = new URL(request.url);
    const attemptId = url.searchParams.get("attemptId") || undefined;

    const attempts = await prisma.examinationAttempt.findMany({
      where: { studentId: session.user.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        status: true,
        startedAt: true,
        submittedAt: true,
        totalScore: true,
        examination: {
          select: {
            id: true,
            code: true,
            title: true,
            totalMarks: true,
            startsAt: true,
            endsAt: true,
            resultsPublished: true,
            questions: {
              orderBy: { order: "asc" },
              select: {
                id: true,
                order: true,
                type: true,
                prompt: true,
                maxMarks: true,
                options: {
                  orderBy: { order: "asc" },
                  select: { id: true, label: true, text: true },
                },
              },
            },
          },
        },
        answers: {
          select: {
            id: true,
            questionId: true,
            selectedOptionId: true,
            selectedOptionIds: true,
            textResponse: true,
            autoScore: true,
            evaluation: {
              select: {
                status: true,
                aiScore: true,
                finalScore: true,
                aiFeedback: true,
                rubricBreakdown: true,
                // Intentionally NEVER selecting teacherNotes or aiPayload internal fields
              },
            },
          },
        },
      },
    });

    const formatted = attempts.map((att) => {
      const published = att.examination.resultsPublished;
      const evals = att.answers.filter((a) => a.evaluation);

      let evaluationStatus: "PUBLISHED" | "GRADED_PENDING_RELEASE" | "PENDING" =
        "PENDING";
      if (published) {
        evaluationStatus = "PUBLISHED";
      } else if (
        evals.length > 0 &&
        evals.every((a) => a.evaluation?.status === EvaluationStatus.REVIEWED)
      ) {
        evaluationStatus = "GRADED_PENDING_RELEASE";
      }

      const answerMap = new Map(att.answers.map((a) => [a.questionId, a]));

      const questionResults = published
        ? att.examination.questions.map((q) => {
            const ans = answerMap.get(q.id);
            const score =
              ans?.evaluation?.finalScore ??
              ans?.evaluation?.aiScore ??
              ans?.autoScore ??
              null;

            let submittedResponse = ans?.textResponse ?? "";
            if (!submittedResponse && ans) {
              if (ans.selectedOptionId) {
                const opt = q.options.find(
                  (o) => o.id === ans.selectedOptionId
                );
                submittedResponse = opt ? `${opt.label}. ${opt.text}` : "";
              } else if (ans.selectedOptionIds.length > 0) {
                submittedResponse = q.options
                  .filter((o) => ans.selectedOptionIds.includes(o.id))
                  .map((o) => `${o.label}. ${o.text}`)
                  .join("; ");
              }
            }

            return {
              questionId: q.id,
              order: q.order,
              type: q.type,
              prompt: q.prompt,
              maxMarks: q.maxMarks,
              submittedResponse,
              score,
              aiFeedback: ans?.evaluation?.aiFeedback ?? null,
              evaluationStatus: ans?.evaluation?.status ?? null,
            };
          })
        : [];

      return {
        id: att.id,
        status: att.status,
        startedAt: att.startedAt,
        submittedAt: att.submittedAt,
        evaluationStatus,
        totalScore: published ? att.totalScore : null,
        examination: {
          id: att.examination.id,
          code: att.examination.code,
          title: att.examination.title,
          totalMarks: att.examination.totalMarks,
          startsAt: att.examination.startsAt,
          endsAt: att.examination.endsAt,
          resultsPublished: published,
        },
        questionResults,
      };
    });

    const selected = attemptId
      ? formatted.find((a) => a.id === attemptId) ?? formatted[0] ?? null
      : formatted[0] ?? null;

    return NextResponse.json({
      attempts: formatted,
      selectedAttempt: selected,
    });
  } catch (error) {
    return handleApiError(error, "Unable to fetch student performance.");
  }
}
