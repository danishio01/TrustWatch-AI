import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/http/api-error";

export async function GET(
  _request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const { attemptId } = await context.params;

    const attempt = await prisma.examinationAttempt.findUnique({
      where: { id: attemptId },
      include: {
        student: {
          select: {
            id: true,
            name: true,
            email: true,
            studentProfile: {
              select: { usn: true, department: true, semester: true },
            },
          },
        },
        examination: {
          include: {
            questions: {
              orderBy: { order: "asc" },
              include: {
                options: { orderBy: { order: "asc" } },
                rubric: true,
              },
            },
          },
        },
        answers: {
          include: {
            evaluation: {
              include: {
                amendments: {
                  orderBy: { createdAt: "desc" },
                  include: {
                    amendedBy: { select: { name: true, email: true } },
                  },
                },
              },
            },
          },
        },
        suspicionScore: true,
        proctoringEvents: {
          orderBy: { serverReceivedAt: "desc" },
          take: 50,
        },
        interventions: {
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!attempt) {
      return NextResponse.json(
        { error: "Examination attempt not found." },
        { status: 404 }
      );
    }

    if (attempt.examination.teacherId !== session.user.id) {
      return NextResponse.json(
        { error: "Forbidden: you do not own this examination." },
        { status: 403 }
      );
    }

    const answerMap = new Map(attempt.answers.map((a) => [a.questionId, a]));

    let objectiveMarksObtained = 0;
    let objectiveMaxMarks = 0;
    let descriptiveMarksObtained = 0;
    let descriptiveMaxMarks = 0;
    const improvementAreas: string[] = [];

    const questionBreakdown = attempt.examination.questions.map((q) => {
      const ans = answerMap.get(q.id);
      const isObjective = q.type === "MCQ" || q.type === "MULTI_SELECT";
      const aiPayload = (ans?.evaluation?.aiPayload ?? {}) as {
        missingConcepts?: string[];
        strengths?: string[];
        weaknesses?: string[];
      };

      const scoreObtained = isObjective
        ? ans?.autoScore ?? 0
        : ans?.evaluation?.finalScore ?? ans?.evaluation?.aiScore ?? 0;

      if (isObjective) {
        objectiveMaxMarks += q.maxMarks;
        objectiveMarksObtained += scoreObtained;
      } else {
        descriptiveMaxMarks += q.maxMarks;
        descriptiveMarksObtained += scoreObtained;
      }

      if (Array.isArray(aiPayload.missingConcepts)) {
        for (const mc of aiPayload.missingConcepts) {
          if (!improvementAreas.includes(mc)) improvementAreas.push(mc);
        }
      }

      let studentResponseDisplay = ans?.textResponse ?? "";
      if (!studentResponseDisplay && ans) {
        if (ans.selectedOptionId) {
          const opt = q.options.find((o) => o.id === ans.selectedOptionId);
          studentResponseDisplay = opt ? `${opt.label}. ${opt.text}` : "";
        } else if (ans.selectedOptionIds.length > 0) {
          studentResponseDisplay = q.options
            .filter((o) => ans.selectedOptionIds.includes(o.id))
            .map((o) => `${o.label}. ${o.text}`)
            .join("; ");
        }
      }

      const correctOptionsDisplay = q.options
        .filter((o) => o.isCorrect)
        .map((o) => `${o.label}. ${o.text}`)
        .join("; ");

      return {
        questionId: q.id,
        order: q.order,
        label: `Q${q.order}`,
        type: q.type,
        difficulty: q.difficulty,
        prompt: q.prompt,
        maxMarks: q.maxMarks,
        marksObtained: scoreObtained,
        isObjective,
        isCorrect: isObjective ? scoreObtained >= q.maxMarks : null,
        studentResponse: studentResponseDisplay,
        correctAnswer: isObjective ? correctOptionsDisplay : null,
        rubric: q.rubric,
        evaluation: ans?.evaluation
          ? {
              id: ans.evaluation.id,
              status: ans.evaluation.status,
              aiScore: ans.evaluation.aiScore,
              finalScore: ans.evaluation.finalScore,
              confidence: ans.evaluation.confidence,
              needsHumanReview: ans.evaluation.needsHumanReview,
              aiFeedback: ans.evaluation.aiFeedback,
              teacherNotes: ans.evaluation.teacherNotes,
              rubricBreakdown: ans.evaluation.rubricBreakdown,
              missingConcepts: aiPayload.missingConcepts ?? [],
              strengths: aiPayload.strengths ?? [],
              weaknesses: aiPayload.weaknesses ?? [],
              amendments: ans.evaluation.amendments,
            }
          : null,
      };
    });

    const historicalAttempts = await prisma.examinationAttempt.findMany({
      where: {
        studentId: attempt.studentId,
        examination: { teacherId: session.user.id },
      },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        status: true,
        totalScore: true,
        submittedAt: true,
        examination: { select: { code: true, title: true, totalMarks: true } },
      },
    });

    const totalMarks = attempt.examination.totalMarks;
    const marksObtained = attempt.totalScore ?? Number((objectiveMarksObtained + descriptiveMarksObtained).toFixed(2));
    const percentage =
      totalMarks > 0 ? Number(((marksObtained / totalMarks) * 100).toFixed(1)) : 0;

    return NextResponse.json({
      student: {
        id: attempt.student.id,
        name: attempt.student.name,
        email: attempt.student.email,
        usn: attempt.student.studentProfile?.usn ?? "—",
        department: attempt.student.studentProfile?.department ?? "—",
        semester: attempt.student.studentProfile?.semester ?? "—",
      },
      examination: {
        id: attempt.examination.id,
        code: attempt.examination.code,
        title: attempt.examination.title,
        totalMarks,
        resultsPublished: attempt.examination.resultsPublished,
      },
      attempt: {
        id: attempt.id,
        status: attempt.status,
        startedAt: attempt.startedAt,
        submittedAt: attempt.submittedAt,
        marksObtained,
        totalMarks,
        percentage,
        riskLevel: attempt.suspicionScore?.riskLevel ?? attempt.riskLevel,
        suspicionScore: attempt.suspicionScore?.score ?? 0,
      },
      splitSummary: {
        objectiveMarksObtained: Number(objectiveMarksObtained.toFixed(2)),
        objectiveMaxMarks,
        descriptiveMarksObtained: Number(descriptiveMarksObtained.toFixed(2)),
        descriptiveMaxMarks,
      },
      improvementAreas,
      questionBreakdown,
      proctoringEvents: attempt.proctoringEvents,
      interventions: attempt.interventions,
      historicalPerformance: historicalAttempts.map((h) => ({
        attemptId: h.id,
        code: h.examination.code,
        title: h.examination.title,
        score: h.totalScore ?? 0,
        maxMarks: h.examination.totalMarks,
        percentage:
          h.examination.totalMarks > 0 && h.totalScore !== null
            ? Number(((h.totalScore / h.examination.totalMarks) * 100).toFixed(1))
            : 0,
      })),
    });
  } catch (error) {
    return handleApiError(error, "Unable to load student performance details.");
  }
}
