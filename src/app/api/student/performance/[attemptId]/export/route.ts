import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { buildCsv } from "@/lib/utils/csv";
import { handleApiError } from "@/lib/http/api-error";

export async function GET(
  _request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.STUDENT]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const { attemptId } = await context.params;
    const attempt = await prisma.examinationAttempt.findUnique({
      where: { id: attemptId },
      select: {
        id: true,
        studentId: true,
        status: true,
        submittedAt: true,
        totalScore: true,
        examination: {
          select: {
            code: true,
            title: true,
            totalMarks: true,
            resultsPublished: true,
            questions: {
              orderBy: { order: "asc" },
              select: { id: true, order: true, type: true, prompt: true, maxMarks: true },
            },
          },
        },
        answers: {
          select: {
            questionId: true,
            autoScore: true,
            evaluation: {
              select: {
                aiScore: true,
                finalScore: true,
                aiFeedback: true,
              },
            },
          },
        },
      },
    });

    if (!attempt) {
      return NextResponse.json({ error: "Attempt not found." }, { status: 404 });
    }

    if (attempt.studentId !== session.user.id) {
      return NextResponse.json(
        { error: "Forbidden: you can only export your own performance report." },
        { status: 403 }
      );
    }

    if (!attempt.examination.resultsPublished) {
      return NextResponse.json(
        { error: "Results have not been published for this examination yet." },
        { status: 403 }
      );
    }

    const answerMap = new Map(attempt.answers.map((a) => [a.questionId, a]));

    const rows = attempt.examination.questions.map((q) => {
      const ans = answerMap.get(q.id);
      const score =
        ans?.evaluation?.finalScore ??
        ans?.evaluation?.aiScore ??
        ans?.autoScore ??
        "";
      return [
        attempt.examination.code,
        attempt.examination.title,
        `Q${q.order}`,
        q.type,
        q.prompt,
        score,
        q.maxMarks,
        ans?.evaluation?.aiFeedback ?? "",
      ];
    });

    const csv = buildCsv(
      [
        "Course Code",
        "Examination",
        "Question",
        "Type",
        "Prompt",
        "Score",
        "Max Marks",
        "Feedback",
      ],
      rows
    );

    const safeCode = attempt.examination.code.replace(/[^a-zA-Z0-9_-]/g, "");
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeCode}-my-performance.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error, "Unable to export performance report.");
  }
}
