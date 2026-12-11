import {
  AttemptStatus,
  EvaluationStatus,
  ExamStatus,
  Prisma,
  QuestionType,
} from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { evaluateDescriptiveAnswerWithGemini } from "@/lib/gemini/answer-evaluator";
import type { ManualEvaluationItem } from "@/lib/validations/evaluation";
import { ServiceError } from "@/server/services/exam-service";

function isSubjectiveType(type: QuestionType): boolean {
  return type === QuestionType.SHORT_ANSWER || type === QuestionType.DESCRIPTIVE;
}

function isFinalizedEvaluation(
  ev: { status: EvaluationStatus; finalScore: number | null } | null | undefined
): boolean {
  if (!ev) return false;
  return (
    (ev.status === EvaluationStatus.REVIEWED ||
      ev.status === EvaluationStatus.AMENDED) &&
    ev.finalScore !== null
  );
}

async function getOwnedExamOrThrow(examId: string, teacherId: string) {
  const exam = await prisma.examination.findUnique({
    where: { id: examId },
    include: {
      questions: {
        orderBy: { order: "asc" },
        include: {
          options: { orderBy: { order: "asc" } },
          rubric: true,
        },
      },
    },
  });

  if (!exam) {
    throw new ServiceError("Examination not found.", 404);
  }
  if (exam.teacherId !== teacherId) {
    throw new ServiceError("Forbidden: you do not own this examination.", 403);
  }
  return exam;
}

export async function recalculateAttemptTotalScore(
  tx: Prisma.TransactionClient,
  attemptId: string
): Promise<number> {
  const answers = await tx.studentAnswer.findMany({
    where: { attemptId },
    include: {
      question: { select: { type: true } },
      evaluation: { select: { finalScore: true, status: true } },
    },
  });

  const total = answers.reduce((sum, ans) => {
    if (!isSubjectiveType(ans.question.type)) {
      return sum + (ans.autoScore ?? 0);
    }
    if (isFinalizedEvaluation(ans.evaluation)) {
      return sum + (ans.evaluation?.finalScore ?? 0);
    }
    return sum;
  }, 0);

  const rounded = Number(total.toFixed(2));
  await tx.examinationAttempt.update({
    where: { id: attemptId },
    data: { totalScore: rounded },
  });

  return rounded;
}

export type EvaluationExamFilter =
  | "ALL"
  | "PENDING_EVALUATION"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "PUBLISHED";

export async function listEvaluationExams(
  teacherId: string,
  filter: EvaluationExamFilter = "ALL"
) {
  const exams = await prisma.examination.findMany({
    where: {
      teacherId,
      status: { not: ExamStatus.DRAFT },
    },
    orderBy: [{ startsAt: "desc" }],
    include: {
      questions: {
        select: { id: true, type: true, maxMarks: true },
      },
      attempts: {
        where: {
          status: {
            in: [AttemptStatus.SUBMITTED, AttemptStatus.FORCE_SUBMITTED],
          },
        },
        select: {
          id: true,
          studentId: true,
          answers: {
            select: {
              questionId: true,
              evaluation: {
                select: { status: true, finalScore: true },
              },
            },
          },
        },
      },
    },
  });

  const rows = exams.map((exam) => {
    const subjectiveQuestions = exam.questions.filter((q) =>
      isSubjectiveType(q.type)
    );
    const totalAttempts = exam.attempts.length;
    let evaluatedStudents = 0;
    let totalSlots = 0;
    let reviewedSlots = 0;

    for (const attempt of exam.attempts) {
      if (subjectiveQuestions.length === 0) {
        evaluatedStudents += 1;
        continue;
      }
      const answerMap = new Map(
        attempt.answers.map((a) => [a.questionId, a.evaluation])
      );
      let attemptDone = true;
      for (const q of subjectiveQuestions) {
        totalSlots += 1;
        if (isFinalizedEvaluation(answerMap.get(q.id))) {
          reviewedSlots += 1;
        } else {
          attemptDone = false;
        }
      }
      if (attemptDone) evaluatedStudents += 1;
    }

    const pendingStudents = Math.max(0, totalAttempts - evaluatedStudents);
    const progressPercent =
      totalAttempts === 0
        ? 0
        : subjectiveQuestions.length === 0
          ? 100
          : totalSlots === 0
            ? 100
            : Math.round((reviewedSlots / totalSlots) * 100);

    let evaluationState: "PENDING_EVALUATION" | "IN_PROGRESS" | "COMPLETED" | "PUBLISHED";
    if (exam.resultsPublished) {
      evaluationState = "PUBLISHED";
    } else if (totalAttempts > 0 && evaluatedStudents === totalAttempts) {
      evaluationState = "COMPLETED";
    } else if (reviewedSlots > 0 || evaluatedStudents > 0) {
      evaluationState = "IN_PROGRESS";
    } else {
      evaluationState = "PENDING_EVALUATION";
    }

    return {
      id: exam.id,
      title: exam.title,
      subject: exam.code,
      status: exam.status,
      startsAt: exam.startsAt,
      endsAt: exam.endsAt,
      totalMarks: exam.totalMarks,
      resultsPublished: exam.resultsPublished,
      evaluationJobStatus: exam.evaluationJobStatus,
      subjectiveQuestionCount: subjectiveQuestions.length,
      submittedAttemptsCount: totalAttempts,
      evaluatedStudentsCount: evaluatedStudents,
      pendingStudentsCount: pendingStudents,
      progressPercent,
      evaluationState,
    };
  });

  const filtered =
    filter === "ALL" ? rows : rows.filter((r) => r.evaluationState === filter);

  return {
    exams: filtered,
    summary: {
      totalExams: rows.length,
      pendingCount: rows.filter((r) => r.evaluationState === "PENDING_EVALUATION").length,
      inProgressCount: rows.filter((r) => r.evaluationState === "IN_PROGRESS").length,
      completedCount: rows.filter((r) => r.evaluationState === "COMPLETED").length,
      publishedCount: rows.filter((r) => r.evaluationState === "PUBLISHED").length,
    },
  };
}

export async function getExamEvaluationRoster(
  examId: string,
  teacherId: string,
  options?: {
    search?: string;
    statusFilter?: "ALL" | "PENDING" | "IN_PROGRESS" | "COMPLETED";
    page?: number;
    pageSize?: number;
  }
) {
  const exam = await getOwnedExamOrThrow(examId, teacherId);

  const attempts = await prisma.examinationAttempt.findMany({
    where: {
      examinationId: examId,
      status: {
        in: [AttemptStatus.SUBMITTED, AttemptStatus.FORCE_SUBMITTED],
      },
    },
    orderBy: [{ submittedAt: "asc" }, { startedAt: "asc" }],
    include: {
      student: {
        select: {
          id: true,
          name: true,
          email: true,
          studentProfile: { select: { usn: true } },
        },
      },
      answers: {
        include: {
          evaluation: {
            select: {
              id: true,
              status: true,
              aiScore: true,
              finalScore: true,
              needsHumanReview: true,
            },
          },
        },
      },
    },
  });

  const objectiveQuestions = exam.questions.filter(
    (q) => !isSubjectiveType(q.type)
  );
  const subjectiveQuestions = exam.questions.filter((q) =>
    isSubjectiveType(q.type)
  );
  const objectiveMaxMarks = objectiveQuestions.reduce(
    (sum, q) => sum + q.maxMarks,
    0
  );
  const descriptiveMaxMarks = subjectiveQuestions.reduce(
    (sum, q) => sum + q.maxMarks,
    0
  );

  const allStudents = attempts.map((attempt) => {
    const answerMap = new Map(
      attempt.answers.map((a) => [a.questionId, a])
    );

    let objectiveScore = 0;
    for (const q of objectiveQuestions) {
      objectiveScore += answerMap.get(q.id)?.autoScore ?? 0;
    }

    let descriptiveScore = 0;
    let reviewedDescriptiveCount = 0;
    let aiSuggestedCount = 0;

    for (const q of subjectiveQuestions) {
      const ev = answerMap.get(q.id)?.evaluation;
      if (ev?.aiScore !== null && ev?.aiScore !== undefined) {
        aiSuggestedCount += 1;
      }
      if (isFinalizedEvaluation(ev)) {
        reviewedDescriptiveCount += 1;
        descriptiveScore += ev?.finalScore ?? 0;
      }
    }

    const descriptiveCount = subjectiveQuestions.length;
    const evaluationStatus: "PENDING" | "IN_PROGRESS" | "COMPLETED" =
      descriptiveCount === 0 || reviewedDescriptiveCount === descriptiveCount
        ? "COMPLETED"
        : reviewedDescriptiveCount > 0
          ? "IN_PROGRESS"
          : "PENDING";

    const totalScore = Number((objectiveScore + descriptiveScore).toFixed(2));

    return {
      studentId: attempt.student.id,
      attemptId: attempt.id,
      name: attempt.student.name,
      email: attempt.student.email,
      usn: attempt.student.studentProfile?.usn ?? null,
      attemptStatus: attempt.status,
      submittedAt: attempt.submittedAt,
      objectiveScore: Number(objectiveScore.toFixed(2)),
      objectiveMaxMarks: Number(objectiveMaxMarks.toFixed(2)),
      descriptiveScore: Number(descriptiveScore.toFixed(2)),
      descriptiveMaxMarks: Number(descriptiveMaxMarks.toFixed(2)),
      totalScore,
      maxMarks: exam.totalMarks,
      descriptiveCount,
      reviewedDescriptiveCount,
      aiSuggestedCount,
      evaluationStatus,
    };
  });

  const search = options?.search?.trim().toLowerCase() ?? "";
  const statusFilter = options?.statusFilter ?? "ALL";

  const filtered = allStudents.filter((s) => {
    if (statusFilter !== "ALL" && s.evaluationStatus !== statusFilter) {
      return false;
    }
    if (!search) return true;
    return (
      s.name.toLowerCase().includes(search) ||
      s.email.toLowerCase().includes(search) ||
      (s.usn?.toLowerCase().includes(search) ?? false)
    );
  });

  const page = Math.max(1, options?.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, options?.pageSize ?? 25));
  const totalFiltered = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const evaluatedCount = allStudents.filter(
    (s) => s.evaluationStatus === "COMPLETED"
  ).length;

  return {
    exam: {
      id: exam.id,
      title: exam.title,
      subject: exam.code,
      status: exam.status,
      totalMarks: exam.totalMarks,
      startsAt: exam.startsAt,
      endsAt: exam.endsAt,
      resultsPublished: exam.resultsPublished,
      evaluationJobStatus: exam.evaluationJobStatus,
      objectiveQuestionCount: objectiveQuestions.length,
      subjectiveQuestionCount: subjectiveQuestions.length,
    },
    summary: {
      submittedCount: allStudents.length,
      evaluatedCount,
      pendingCount: allStudents.length - evaluatedCount,
      allStudentsEvaluated:
        allStudents.length > 0 && evaluatedCount === allStudents.length,
    },
    students: paginated,
    pagination: {
      page,
      pageSize,
      totalItems: totalFiltered,
      totalPages,
    },
  };
}

export async function getStudentEvaluationWorkspace(
  examId: string,
  studentId: string,
  teacherId: string
) {
  const exam = await getOwnedExamOrThrow(examId, teacherId);

  const attempt = await prisma.examinationAttempt.findUnique({
    where: {
      examinationId_studentId: { examinationId: examId, studentId },
    },
    include: {
      student: {
        select: {
          id: true,
          name: true,
          email: true,
          studentProfile: { select: { usn: true } },
        },
      },
      answers: {
        include: {
          evaluation: {
            include: {
              amendments: {
                orderBy: { createdAt: "desc" },
                include: {
                  amendedBy: { select: { id: true, name: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!attempt) {
    throw new ServiceError(
      "Student attempt not found for this examination.",
      404
    );
  }
  if (
    attempt.status !== AttemptStatus.SUBMITTED &&
    attempt.status !== AttemptStatus.FORCE_SUBMITTED
  ) {
    throw new ServiceError(
      `Student attempt is currently ${attempt.status} and cannot be evaluated until submitted.`,
      409
    );
  }

  const answerByQuestion = new Map(
    attempt.answers.map((a) => [a.questionId, a])
  );

  let objectiveScore = 0;
  let objectiveMaxMarks = 0;
  let descriptiveScore = 0;
  let descriptiveMaxMarks = 0;
  let descriptiveCount = 0;
  let reviewedDescriptiveCount = 0;

  const questions = exam.questions.map((q) => {
    const ans = answerByQuestion.get(q.id) ?? null;
    const isSubjective = isSubjectiveType(q.type);
    const ev = ans?.evaluation ?? null;

    if (!isSubjective) {
      objectiveMaxMarks += q.maxMarks;
      objectiveScore += ans?.autoScore ?? 0;
    } else {
      descriptiveCount += 1;
      descriptiveMaxMarks += q.maxMarks;
      if (isFinalizedEvaluation(ev)) {
        reviewedDescriptiveCount += 1;
        descriptiveScore += ev?.finalScore ?? 0;
      }
    }

    return {
      questionId: q.id,
      order: q.order,
      type: q.type,
      isSubjective,
      prompt: q.prompt,
      maxMarks: q.maxMarks,
      explanation: q.explanation,
      options: q.options.map((opt) => ({
        id: opt.id,
        label: opt.label,
        text: opt.text,
        isCorrect: opt.isCorrect,
      })),
      rubric: q.rubric
        ? {
            criteria: q.rubric.criteria,
            sampleAnswer: q.rubric.sampleAnswer,
          }
        : null,
      answer: ans
        ? {
            id: ans.id,
            selectedOptionId: ans.selectedOptionId,
            selectedOptionIds: ans.selectedOptionIds,
            textResponse: ans.textResponse,
            autoScore: ans.autoScore,
          }
        : null,
      evaluation: ev
        ? {
            id: ev.id,
            status: ev.status,
            aiScore: ev.aiScore,
            finalScore: ev.finalScore,
            confidence: ev.confidence,
            needsHumanReview: ev.needsHumanReview,
            aiFeedback: ev.aiFeedback,
            teacherNotes: ev.teacherNotes,
            rubricBreakdown: ev.rubricBreakdown,
            aiPayload: ev.aiPayload,
            approvedAt: ev.approvedAt,
            amendments: ev.amendments,
          }
        : null,
    };
  });

  const evaluationStatus: "PENDING" | "IN_PROGRESS" | "COMPLETED" =
    descriptiveCount === 0 || reviewedDescriptiveCount === descriptiveCount
      ? "COMPLETED"
      : reviewedDescriptiveCount > 0
        ? "IN_PROGRESS"
        : "PENDING";

  return {
    exam: {
      id: exam.id,
      title: exam.title,
      subject: exam.code,
      totalMarks: exam.totalMarks,
      startsAt: exam.startsAt,
      endsAt: exam.endsAt,
      resultsPublished: exam.resultsPublished,
      evaluationJobStatus: exam.evaluationJobStatus,
    },
    student: {
      id: attempt.student.id,
      name: attempt.student.name,
      email: attempt.student.email,
      usn: attempt.student.studentProfile?.usn ?? null,
    },
    attempt: {
      id: attempt.id,
      status: attempt.status,
      submittedAt: attempt.submittedAt,
      totalScore: Number((objectiveScore + descriptiveScore).toFixed(2)),
      objectiveScore: Number(objectiveScore.toFixed(2)),
      objectiveMaxMarks: Number(objectiveMaxMarks.toFixed(2)),
      descriptiveScore: Number(descriptiveScore.toFixed(2)),
      descriptiveMaxMarks: Number(descriptiveMaxMarks.toFixed(2)),
      descriptiveCount,
      reviewedDescriptiveCount,
      evaluationStatus,
    },
    questions,
  };
}

export async function generateQuestionAiSuggestion(
  examId: string,
  teacherId: string,
  target: { answerId?: string; studentId?: string; questionId?: string }
) {
  const exam = await getOwnedExamOrThrow(examId, teacherId);

  let answerRecord = null;
  if (target.answerId) {
    answerRecord = await prisma.studentAnswer.findUnique({
      where: { id: target.answerId },
      include: {
        attempt: true,
        question: { include: { rubric: true } },
        evaluation: true,
      },
    });
    if (!answerRecord || answerRecord.attempt.examinationId !== examId) {
      throw new ServiceError("Answer not found in this examination.", 404);
    }
  } else if (target.studentId && target.questionId) {
    const attempt = await prisma.examinationAttempt.findUnique({
      where: {
        examinationId_studentId: {
          examinationId: examId,
          studentId: target.studentId,
        },
      },
    });
    if (!attempt) {
      throw new ServiceError("Student attempt not found.", 404);
    }
    const question = exam.questions.find((q) => q.id === target.questionId);
    if (!question) {
      throw new ServiceError("Question not found in this examination.", 404);
    }
    answerRecord = await prisma.studentAnswer.upsert({
      where: {
        attemptId_questionId: {
          attemptId: attempt.id,
          questionId: question.id,
        },
      },
      update: {},
      create: {
        attemptId: attempt.id,
        questionId: question.id,
        textResponse: "",
      },
      include: {
        attempt: true,
        question: { include: { rubric: true } },
        evaluation: true,
      },
    });
  } else {
    throw new ServiceError(
      "Provide either answerId or both studentId and questionId.",
      400
    );
  }

  if (!isSubjectiveType(answerRecord.question.type)) {
    throw new ServiceError(
      "AI suggestions are only available for short-answer and descriptive questions.",
      400
    );
  }

  const rawCriteria = answerRecord.question.rubric?.criteria;
  const rubricCriteria = Array.isArray(rawCriteria)
    ? rawCriteria
        .map((item) => {
          const obj = item as Record<string, unknown>;
          const name =
            typeof obj?.name === "string"
              ? obj.name.trim()
              : typeof obj?.criterionName === "string"
                ? obj.criterionName.trim()
                : "";
          const marks = Number(obj?.marks ?? obj?.maxMarks ?? 0);
          return name && Number.isFinite(marks) && marks > 0
            ? { name, marks }
            : null;
        })
        .filter((c): c is { name: string; marks: number } => c !== null)
    : undefined;

  const { output, needsHumanReview } = await evaluateDescriptiveAnswerWithGemini({
    questionPrompt: answerRecord.question.prompt,
    questionType: answerRecord.question.type,
    maxMarks: answerRecord.question.maxMarks,
    studentAnswer: answerRecord.textResponse ?? "",
    rubricCriteria,
    sampleAnswer:
      answerRecord.question.rubric?.sampleAnswer ??
      answerRecord.question.explanation,
  });

  // Never overwrite existing finalScore or teacher approval status
  const saved = await prisma.evaluation.upsert({
    where: { answerId: answerRecord.id },
    update: {
      aiScore: output.suggestedMarks,
      confidence: output.confidence,
      aiFeedback: output.explanation,
      rubricBreakdown: output.criteriaAssessment,
      aiPayload: output,
      // Keep needsHumanReview true if not yet reviewed
      ...(isFinalizedEvaluation(answerRecord.evaluation)
        ? {}
        : {
            needsHumanReview: true,
            status: EvaluationStatus.PENDING,
          }),
    },
    create: {
      answerId: answerRecord.id,
      aiScore: output.suggestedMarks,
      finalScore: null,
      confidence: output.confidence,
      needsHumanReview: needsHumanReview || true,
      aiFeedback: output.explanation,
      rubricBreakdown: output.criteriaAssessment,
      aiPayload: output,
      status: EvaluationStatus.PENDING,
    },
  });

  return {
    questionId: answerRecord.questionId,
    answerId: answerRecord.id,
    evaluation: saved,
  };
}

export async function generateStudentAiFeedback(
  examId: string,
  studentId: string,
  teacherId: string
) {
  const exam = await getOwnedExamOrThrow(examId, teacherId);

  const attempt = await prisma.examinationAttempt.findUnique({
    where: {
      examinationId_studentId: { examinationId: examId, studentId },
    },
  });
  if (!attempt) {
    throw new ServiceError("Student attempt not found.", 404);
  }
  if (
    attempt.status !== AttemptStatus.SUBMITTED &&
    attempt.status !== AttemptStatus.FORCE_SUBMITTED
  ) {
    throw new ServiceError(
      "AI feedback can only be generated for submitted attempts.",
      409
    );
  }

  const subjectiveQuestions = exam.questions.filter((q) =>
    isSubjectiveType(q.type)
  );
  if (subjectiveQuestions.length === 0) {
    return { suggestions: [], message: "No subjective questions in this exam." };
  }

  const suggestions = [];
  for (const q of subjectiveQuestions) {
    const res = await generateQuestionAiSuggestion(examId, teacherId, {
      studentId,
      questionId: q.id,
    });
    suggestions.push(res);
  }

  await prisma.auditLog.create({
    data: {
      actorId: teacherId,
      action: "STUDENT_AI_FEEDBACK_GENERATED",
      targetType: "ExaminationAttempt",
      targetId: attempt.id,
      metadata: {
        examId,
        studentId,
        questionCount: suggestions.length,
      },
    },
  });

  return {
    attemptId: attempt.id,
    suggestions,
  };
}

export async function saveStudentManualEvaluations(
  examId: string,
  studentId: string,
  teacherId: string,
  items: ManualEvaluationItem[]
) {
  const exam = await getOwnedExamOrThrow(examId, teacherId);
  if (exam.resultsPublished) {
    throw new ServiceError(
      "Results are already published. Use the audited post-publication amendment workflow.",
      409
    );
  }

  const attempt = await prisma.examinationAttempt.findUnique({
    where: {
      examinationId_studentId: { examinationId: examId, studentId },
    },
  });
  if (!attempt) {
    throw new ServiceError("Student attempt not found.", 404);
  }
  if (
    attempt.status !== AttemptStatus.SUBMITTED &&
    attempt.status !== AttemptStatus.FORCE_SUBMITTED
  ) {
    throw new ServiceError(
      "Cannot evaluate an attempt that has not been submitted.",
      409
    );
  }

  const questionMap = new Map(exam.questions.map((q) => [q.id, q]));
  for (const item of items) {
    const q = questionMap.get(item.questionId);
    if (!q) {
      throw new ServiceError(
        `Question ${item.questionId} does not belong to this examination.`,
        400
      );
    }
    if (!isSubjectiveType(q.type)) {
      throw new ServiceError(
        `Question ${q.order} is auto-graded (${q.type}) and cannot be manually overwritten here.`,
        400
      );
    }
    if (item.finalScore < 0 || item.finalScore > q.maxMarks) {
      throw new ServiceError(
        `Score for question ${q.order} must be between 0 and ${q.maxMarks}.`,
        400
      );
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    const savedEvaluations = [];

    for (const item of items) {
      const ans = await tx.studentAnswer.upsert({
        where: {
          attemptId_questionId: {
            attemptId: attempt.id,
            questionId: item.questionId,
          },
        },
        update: {},
        create: {
          attemptId: attempt.id,
          questionId: item.questionId,
          textResponse: "",
        },
      });

      const ev = await tx.evaluation.upsert({
        where: { answerId: ans.id },
        update: {
          finalScore: Number(item.finalScore.toFixed(2)),
          ...(item.teacherNotes !== undefined
            ? { teacherNotes: item.teacherNotes }
            : {}),
          evaluatorId: teacherId,
          needsHumanReview: false,
          status: EvaluationStatus.REVIEWED,
          approvedAt: new Date(),
        },
        create: {
          answerId: ans.id,
          finalScore: Number(item.finalScore.toFixed(2)),
          teacherNotes: item.teacherNotes ?? null,
          evaluatorId: teacherId,
          needsHumanReview: false,
          status: EvaluationStatus.REVIEWED,
          approvedAt: new Date(),
        },
      });
      savedEvaluations.push(ev);
    }

    const totalScore = await recalculateAttemptTotalScore(tx, attempt.id);

    await tx.auditLog.create({
      data: {
        actorId: teacherId,
        action: "EVALUATION_MANUAL_SAVED",
        targetType: "ExaminationAttempt",
        targetId: attempt.id,
        metadata: {
          examId,
          studentId,
          count: items.length,
          totalScore,
        },
      },
    });

    return { savedEvaluations, totalScore };
  });

  return result;
}

export async function completeExamEvaluation(examId: string, teacherId: string) {
  const roster = await getExamEvaluationRoster(examId, teacherId, {
    page: 1,
    pageSize: 1000,
  });

  if (roster.summary.submittedCount === 0) {
    throw new ServiceError(
      "Cannot complete evaluation: no submitted student attempts exist for this examination.",
      409
    );
  }

  if (!roster.summary.allStudentsEvaluated) {
    const pendingNames = roster.students
      .filter((s) => s.evaluationStatus !== "COMPLETED")
      .slice(0, 5)
      .map((s) => s.name)
      .join(", ");

    throw new ServiceError(
      `Cannot complete evaluation: ${roster.summary.pendingCount} student(s) still have ungraded descriptive/short-answer questions (${pendingNames}${roster.summary.pendingCount > 5 ? "..." : ""}).`,
      409
    );
  }

  const updated = await prisma.examination.update({
    where: { id: examId },
    data: { evaluationJobStatus: "COMPLETED" },
  });

  await prisma.auditLog.create({
    data: {
      actorId: teacherId,
      action: "EXAM_EVALUATION_COMPLETED",
      targetType: "Examination",
      targetId: examId,
      metadata: {
        submittedCount: roster.summary.submittedCount,
      },
    },
  });

  return updated;
}
