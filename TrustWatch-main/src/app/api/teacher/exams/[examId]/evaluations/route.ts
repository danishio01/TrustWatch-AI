import { NextResponse } from "next/server";
import {
  AttemptStatus,
  EvaluationStatus,
  QuestionType,
  UserRole,
} from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";

export async function GET(
  _request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  const { examId } = await context.params;
  const exam = await prisma.examination.findUnique({
    where: { id: examId },
    select: {
      id: true,
      code: true,
      title: true,
      status: true,
      teacherId: true,
      resultsPublished: true,
      evaluationJobStatus: true,
      similarityThreshold: true,
    },
  });

  if (!exam) {
    return NextResponse.json(
      { error: "Examination not found." },
      { status: 404 }
    );
  }
  if (exam.teacherId !== session.user.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const answers = await prisma.studentAnswer.findMany({
    where: {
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
    include: {
      attempt: {
        select: {
          id: true,
          status: true,
          totalScore: true,
          student: {
            select: {
              id: true,
              name: true,
              studentProfile: { select: { usn: true } },
            },
          },
        },
      },
      question: {
        select: {
          id: true,
          order: true,
          type: true,
          prompt: true,
          maxMarks: true,
          rubric: true,
        },
      },
      evaluation: true,
    },
    orderBy: [{ question: { order: "asc" } }],
  });

  const progress = {
    totalSubjectiveAnswers: answers.length,
    pending: answers.filter(
      (a) => !a.evaluation || a.evaluation.status === EvaluationStatus.PENDING
    ).length,
    aiGraded: answers.filter(
      (a) => a.evaluation?.status === EvaluationStatus.AI_GRADED
    ).length,
    reviewed: answers.filter(
      (a) =>
        a.evaluation?.status === EvaluationStatus.REVIEWED ||
        a.evaluation?.status === EvaluationStatus.AMENDED
    ).length,
    lowConfidence: answers.filter((a) => a.evaluation?.needsHumanReview).length,
  };

  const reports = await prisma.similarityReport.findMany({
    where: { examinationId: examId },
    orderBy: { combinedScore: "desc" },
  });

  const attemptStudentMap = new Map(
    answers.map((a) => [a.attempt.id, a.attempt.student.name])
  );
  const questionPromptMap = new Map(
    answers.map((a) => [a.question.id, `Q${a.question.order}: ${a.question.prompt}`])
  );

  const enrichedReports = reports.map((r) => ({
    ...r,
    studentAName: attemptStudentMap.get(r.attemptAId) ?? r.attemptAId,
    studentBName: attemptStudentMap.get(r.attemptBId) ?? r.attemptBId,
    questionLabel: questionPromptMap.get(r.questionId) ?? r.questionId,
  }));

  // Build connected-component similarity groups for flagged pairs
  const adj = new Map<string, Set<string>>();
  for (const r of enrichedReports.filter((x) => x.flagged)) {
    if (!adj.has(r.attemptAId)) adj.set(r.attemptAId, new Set());
    if (!adj.has(r.attemptBId)) adj.set(r.attemptBId, new Set());
    adj.get(r.attemptAId)!.add(r.attemptBId);
    adj.get(r.attemptBId)!.add(r.attemptAId);
  }
  const visited = new Set<string>();
  const similarityGroups: { groupId: string; members: string[] }[] = [];
  for (const node of adj.keys()) {
    if (visited.has(node)) continue;
    const queue = [node];
    const members: string[] = [];
    visited.add(node);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      members.push(attemptStudentMap.get(cur) ?? cur);
      for (const nxt of adj.get(cur) ?? []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    similarityGroups.push({
      groupId: `GRP-${similarityGroups.length + 1}`,
      members,
    });
  }

  return NextResponse.json({
    exam,
    progress,
    items: answers,
    similarityReports: enrichedReports,
    similarityGroups,
  });
}
