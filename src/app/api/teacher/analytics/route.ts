import { NextResponse } from "next/server";
import { AttemptStatus, EvaluationStatus, UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/http/api-error";

export async function GET(request: Request) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const url = new URL(request.url);
    const examIdParam = url.searchParams.get("examId") || undefined;
    const fromParam = url.searchParams.get("from");
    const toParam = url.searchParams.get("to");
    const page = Math.max(1, Number(url.searchParams.get("page") || "1") || 1);
    const pageSize = Math.min(
      50,
      Math.max(5, Number(url.searchParams.get("pageSize") || "10") || 10)
    );

    const dateFilter: { gte?: Date; lte?: Date } = {};
    if (fromParam) {
      const d = new Date(fromParam);
      if (!Number.isNaN(d.getTime())) dateFilter.gte = d;
    }
    if (toParam) {
      const d = new Date(toParam);
      if (!Number.isNaN(d.getTime())) {
        d.setHours(23, 59, 59, 999);
        dateFilter.lte = d;
      }
    }

    const exams = await prisma.examination.findMany({
      where: {
        teacherId: session.user.id,
        ...(Object.keys(dateFilter).length > 0 ? { startsAt: dateFilter } : {}),
      },
      orderBy: { startsAt: "desc" },
      select: {
        id: true,
        code: true,
        title: true,
        status: true,
        startsAt: true,
        endsAt: true,
        totalMarks: true,
        resultsPublished: true,
        evaluationJobStatus: true,
      },
    });

    if (exams.length === 0) {
      return NextResponse.json({
        exams: [],
        selectedExamId: null,
        summary: {
          totalExams: 0,
          totalAttempts: 0,
          submittedAttempts: 0,
          avgPercentage: 0,
          highestPercentage: 0,
          lowestPercentage: 0,
          pendingEvaluations: 0,
          reviewedEvaluations: 0,
          totalIncidents: 0,
          flaggedAttempts: 0,
        },
        examComparisons: [],
        questionPerformance: [],
        incidentByType: [],
        incidentBySeverity: [],
        riskDistribution: [],
        studentPerformance: {
          items: [],
          total: 0,
          page,
          pageSize,
          totalPages: 1,
        },
      });
    }

    const examIds = exams.map((e) => e.id);
    const selectedExamId =
      examIdParam && examIds.includes(examIdParam) ? examIdParam : exams[0].id;

    // Fetch attempts & events across teacher's filtered exams for comparisons & global summary
    const allAttempts = await prisma.examinationAttempt.findMany({
      where: { examinationId: { in: examIds } },
      select: {
        id: true,
        examinationId: true,
        studentId: true,
        status: true,
        startedAt: true,
        submittedAt: true,
        totalScore: true,
        riskLevel: true,
        suspicionScore: {
          select: { score: true, riskLevel: true, eventCount: true },
        },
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
            id: true,
            questionId: true,
            autoScore: true,
            evaluation: {
              select: {
                status: true,
                aiScore: true,
                finalScore: true,
                needsHumanReview: true,
              },
            },
          },
        },
        _count: { select: { proctoringEvents: true } },
      },
      orderBy: { submittedAt: "desc" },
    });

    const examMap = new Map(exams.map((e) => [e.id, e]));

    // Global summary across filtered exams
    const submittedAttempts = allAttempts.filter(
      (a) =>
        a.status === AttemptStatus.SUBMITTED ||
        a.status === AttemptStatus.FORCE_SUBMITTED
    );

    const scoredPercentages = submittedAttempts
      .filter((a) => a.totalScore !== null)
      .map((a) => {
        const max = examMap.get(a.examinationId)?.totalMarks ?? 0;
        return max > 0 ? ((a.totalScore ?? 0) / max) * 100 : 0;
      });

    const avgPercentage =
      scoredPercentages.length > 0
        ? Number(
            (
              scoredPercentages.reduce((s, v) => s + v, 0) /
              scoredPercentages.length
            ).toFixed(1)
          )
        : 0;
    const highestPercentage =
      scoredPercentages.length > 0
        ? Number(Math.max(...scoredPercentages).toFixed(1))
        : 0;
    const lowestPercentage =
      scoredPercentages.length > 0
        ? Number(Math.min(...scoredPercentages).toFixed(1))
        : 0;

    let pendingEvaluations = 0;
    let reviewedEvaluations = 0;
    let totalIncidents = 0;
    let flaggedAttempts = 0;

    for (const att of allAttempts) {
      totalIncidents += att._count.proctoringEvents;
      const risk = att.suspicionScore?.riskLevel ?? att.riskLevel;
      if (risk === "HIGH" || risk === "CRITICAL") {
        flaggedAttempts += 1;
      }
      for (const ans of att.answers) {
        if (ans.evaluation) {
          if (ans.evaluation.status === EvaluationStatus.REVIEWED) {
            reviewedEvaluations += 1;
          } else {
            pendingEvaluations += 1;
          }
        }
      }
    }

    // Exam comparisons
    const examComparisons = exams.map((exam) => {
      const attemptsForExam = allAttempts.filter(
        (a) => a.examinationId === exam.id
      );
      const submittedForExam = attemptsForExam.filter(
        (a) =>
          a.status === AttemptStatus.SUBMITTED ||
          a.status === AttemptStatus.FORCE_SUBMITTED
      );
      const scores = submittedForExam
        .filter((a) => a.totalScore !== null)
        .map((a) => a.totalScore ?? 0);

      const avgScore =
        scores.length > 0
          ? Number(
              (scores.reduce((s, v) => s + v, 0) / scores.length).toFixed(1)
            )
          : 0;
      const highScore = scores.length > 0 ? Math.max(...scores) : 0;
      const lowScore = scores.length > 0 ? Math.min(...scores) : 0;
      const avgPct =
        exam.totalMarks > 0 && scores.length > 0
          ? Number(((avgScore / exam.totalMarks) * 100).toFixed(1))
          : 0;

      const incidents = attemptsForExam.reduce(
        (s, a) => s + a._count.proctoringEvents,
        0
      );

      let evalTotal = 0;
      let evalReviewed = 0;
      for (const a of attemptsForExam) {
        for (const ans of a.answers) {
          if (ans.evaluation) {
            evalTotal += 1;
            if (ans.evaluation.status === EvaluationStatus.REVIEWED) {
              evalReviewed += 1;
            }
          }
        }
      }

      return {
        examId: exam.id,
        code: exam.code,
        title: exam.title,
        status: exam.status,
        startsAt: exam.startsAt,
        totalMarks: exam.totalMarks,
        participationCount: attemptsForExam.length,
        submittedCount: submittedForExam.length,
        avgScore,
        avgPercentage: avgPct,
        highestScore: highScore,
        lowestScore: lowScore,
        incidents,
        evaluationCompletionPct:
          evalTotal > 0 ? Math.round((evalReviewed / evalTotal) * 100) : 100,
      };
    });

    // Selected exam details: question-wise performance, incident breakdown, paginated student table
    const selectedExam = examMap.get(selectedExamId)!;
    const selectedQuestions = await prisma.question.findMany({
      where: { examinationId: selectedExamId },
      orderBy: { order: "asc" },
      select: {
        id: true,
        order: true,
        type: true,
        prompt: true,
        maxMarks: true,
        difficulty: true,
      },
    });

    const selectedAttempts = allAttempts.filter(
      (a) => a.examinationId === selectedExamId
    );

    const questionPerformance = selectedQuestions.map((q) => {
      const qScores: number[] = [];
      for (const att of selectedAttempts) {
        const ans = att.answers.find((a) => a.questionId === q.id);
        if (!ans) continue;
        const score =
          ans.evaluation?.finalScore ??
          ans.evaluation?.aiScore ??
          ans.autoScore;
        if (score !== null && score !== undefined) {
          qScores.push(score);
        }
      }
      const avg =
        qScores.length > 0
          ? Number(
              (qScores.reduce((s, v) => s + v, 0) / qScores.length).toFixed(2)
            )
          : 0;
      const avgPct =
        q.maxMarks > 0 && qScores.length > 0
          ? Number(((avg / q.maxMarks) * 100).toFixed(1))
          : 0;
      return {
        questionId: q.id,
        order: q.order,
        label: `Q${q.order}`,
        type: q.type,
        difficulty: q.difficulty,
        promptPreview:
          q.prompt.length > 80 ? `${q.prompt.slice(0, 77)}...` : q.prompt,
        maxMarks: q.maxMarks,
        gradedCount: qScores.length,
        avgScore: avg,
        avgPercentage: avgPct,
      };
    });

    // Proctoring events breakdown for selected exam (or all filtered exams)
    const selectedAttemptIds = selectedAttempts.map((a) => a.id);
    const proctoringEvents =
      selectedAttemptIds.length > 0
        ? await prisma.proctoringEvent.findMany({
            where: { attemptId: { in: selectedAttemptIds } },
            select: { type: true, severity: true },
          })
        : [];

    const typeCounts = new Map<string, number>();
    const severityCounts = new Map<string, number>();
    for (const evt of proctoringEvents) {
      typeCounts.set(evt.type, (typeCounts.get(evt.type) ?? 0) + 1);
      severityCounts.set(evt.severity, (severityCounts.get(evt.severity) ?? 0) + 1);
    }

    const incidentByType = Array.from(typeCounts.entries())
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => b.count - a.count);

    const incidentBySeverity = (["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const).map(
      (severity) => ({
        severity,
        count: severityCounts.get(severity) ?? 0,
      })
    );

    const riskCounts = new Map<string, number>();
    for (const att of selectedAttempts) {
      const risk = att.suspicionScore?.riskLevel ?? att.riskLevel;
      riskCounts.set(risk, (riskCounts.get(risk) ?? 0) + 1);
    }
    const riskDistribution = (
      ["NORMAL", "LOW", "MEDIUM", "HIGH", "CRITICAL"] as const
    ).map((level) => ({
      level,
      count: riskCounts.get(level) ?? 0,
    }));

    // Paginated student performance for selected exam
    const totalStudents = selectedAttempts.length;
    const totalPages = Math.max(1, Math.ceil(totalStudents / pageSize));
    const safePage = Math.min(page, totalPages);
    const pagedAttempts = selectedAttempts.slice(
      (safePage - 1) * pageSize,
      safePage * pageSize
    );

    const studentPerformanceItems = pagedAttempts.map((att) => {
      const evals = att.answers.filter((a) => a.evaluation);
      let evalStatus: "NONE" | "PENDING" | "AI_GRADED" | "REVIEWED" = "NONE";
      if (evals.length > 0) {
        if (evals.every((a) => a.evaluation?.status === EvaluationStatus.REVIEWED)) {
          evalStatus = "REVIEWED";
        } else if (
          evals.some((a) => a.evaluation?.status === EvaluationStatus.AI_GRADED)
        ) {
          evalStatus = "AI_GRADED";
        } else {
          evalStatus = "PENDING";
        }
      }

      const pct =
        selectedExam.totalMarks > 0 && att.totalScore !== null
          ? Number(((att.totalScore / selectedExam.totalMarks) * 100).toFixed(1))
          : null;

      return {
        attemptId: att.id,
        studentName: att.student.name,
        studentEmail: att.student.email,
        usn: att.student.studentProfile?.usn ?? "—",
        status: att.status,
        submittedAt: att.submittedAt,
        totalScore: att.totalScore,
        maxMarks: selectedExam.totalMarks,
        percentage: pct,
        evaluationStatus: evalStatus,
        riskLevel: att.suspicionScore?.riskLevel ?? att.riskLevel,
        suspicionScore: att.suspicionScore?.score ?? 0,
        incidentCount: att._count.proctoringEvents,
      };
    });

    return NextResponse.json({
      exams,
      selectedExamId,
      summary: {
        totalExams: exams.length,
        totalAttempts: allAttempts.length,
        submittedAttempts: submittedAttempts.length,
        avgPercentage,
        highestPercentage,
        lowestPercentage,
        pendingEvaluations,
        reviewedEvaluations,
        totalIncidents,
        flaggedAttempts,
      },
      examComparisons,
      questionPerformance,
      incidentByType,
      incidentBySeverity,
      riskDistribution,
      studentPerformance: {
        items: studentPerformanceItems,
        total: totalStudents,
        page: safePage,
        pageSize,
        totalPages,
      },
    });
  } catch (error) {
    return handleApiError(error, "Unable to compute teacher analytics.");
  }
}
