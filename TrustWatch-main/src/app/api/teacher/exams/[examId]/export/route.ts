import { NextResponse } from "next/server";
import { EvaluationStatus, UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { buildCsv } from "@/lib/utils/csv";
import { handleApiError } from "@/lib/http/api-error";

export async function GET(
  request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const { examId } = await context.params;
    const url = new URL(request.url);
    const type = url.searchParams.get("type") ?? "results";

    const exam = await prisma.examination.findUnique({
      where: { id: examId },
      include: {
        questions: {
          orderBy: { order: "asc" },
          select: { id: true, order: true, type: true, maxMarks: true },
        },
        attempts: {
          orderBy: { submittedAt: "desc" },
          include: {
            student: {
              select: {
                name: true,
                email: true,
                studentProfile: { select: { usn: true, department: true } },
              },
            },
            suspicionScore: { select: { score: true, riskLevel: true } },
            answers: {
              include: { evaluation: { select: { status: true } } },
            },
            _count: { select: { proctoringEvents: true } },
          },
        },
      },
    });

    if (!exam) {
      return NextResponse.json(
        { error: "Examination not found." },
        { status: 404 }
      );
    }

    if (exam.teacherId !== session.user.id) {
      return NextResponse.json(
        { error: "Forbidden: you do not own this examination." },
        { status: 403 }
      );
    }

    await prisma.auditLog.create({
      data: {
        actorId: session.user.id,
        action: "EXAM_RESULTS_EXPORTED",
        targetType: "Examination",
        targetId: exam.id,
        metadata: { type, attemptCount: exam.attempts.length },
      },
    });

    if (type === "summary") {
      const submitted = exam.attempts.filter(
        (a) => a.status === "SUBMITTED" || a.status === "FORCE_SUBMITTED"
      );
      const scores = submitted
        .map((a) => a.totalScore)
        .filter((s): s is number => s !== null);
      const avgScore =
        scores.length > 0
          ? (scores.reduce((acc, v) => acc + v, 0) / scores.length).toFixed(2)
          : "N/A";
      const highScore = scores.length > 0 ? Math.max(...scores) : "N/A";
      const lowScore = scores.length > 0 ? Math.min(...scores) : "N/A";

      const csv = buildCsv(
        ["Metric", "Value"],
        [
          ["Examination Code", exam.code],
          ["Title", exam.title],
          ["Status", exam.status],
          ["Results Published", exam.resultsPublished ? "Yes" : "No"],
          ["Total Marks", exam.totalMarks],
          ["Question Count", exam.questions.length],
          ["Total Attempts", exam.attempts.length],
          ["Submitted Attempts", submitted.length],
          ["Average Score", avgScore],
          ["Highest Score", highScore],
          ["Lowest Score", lowScore],
          ["Exported At", new Date().toISOString()],
        ]
      );

      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${exam.code.replace(/[^a-zA-Z0-9_-]/g, "")}-summary.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const headers = [
      "Student Name",
      "USN",
      "Department",
      "Email",
      "Attempt Status",
      "Started At",
      "Submitted At",
      "Total Score",
      "Max Marks",
      "Percentage",
      "Evaluation Status",
      "Priority Tier",
      "Suspicion Score",
      "Incident Count",
    ];

    const rows = exam.attempts.map((att) => {
      const evals = att.answers.filter((a) => a.evaluation);
      let evalStatus = "AUTO_ONLY";
      if (evals.length > 0) {
        evalStatus = evals.every(
          (a) => a.evaluation?.status === EvaluationStatus.REVIEWED
        )
          ? "REVIEWED"
          : "PENDING_REVIEW";
      }

      const pct =
        exam.totalMarks > 0 && att.totalScore !== null
          ? `${((att.totalScore / exam.totalMarks) * 100).toFixed(1)}%`
          : "";

      return [
        att.student.name,
        att.student.studentProfile?.usn ?? "",
        att.student.studentProfile?.department ?? "",
        att.student.email,
        att.status,
        att.startedAt ? att.startedAt.toISOString() : "",
        att.submittedAt ? att.submittedAt.toISOString() : "",
        att.totalScore ?? "",
        exam.totalMarks,
        pct,
        evalStatus,
        att.suspicionScore?.riskLevel ?? att.riskLevel,
        att.suspicionScore?.score ?? 0,
        att._count.proctoringEvents,
      ];
    });

    const csv = buildCsv(headers, rows);
    const safeCode = exam.code.replace(/[^a-zA-Z0-9_-]/g, "");

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeCode}-results.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error, "Unable to export examination results.");
  }
}
