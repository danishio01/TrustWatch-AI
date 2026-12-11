import { NextResponse } from "next/server";
import {
  DifficultyLevel,
  ExamStatus,
  PaperGenerationStatus,
  QuestionType,
  UserRole,
} from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import {
  generatedPaperPayloadSchema,
  publishGeneratedPaperSchema,
} from "@/lib/validations/question-generation";

export async function POST(
  request: Request,
  context: { params: Promise<{ paperId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  const { paperId } = await context.params;
  const paper = await prisma.generatedQuestionPaper.findUnique({
    where: { id: paperId },
  });

  if (!paper) {
    return NextResponse.json({ error: "Paper not found." }, { status: 404 });
  }
  if (paper.teacherId !== session.user.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  if (paper.status !== PaperGenerationStatus.APPROVED) {
    return NextResponse.json(
      {
        error:
          "AI-generated papers must be explicitly approved by the teacher before publishing.",
      },
      { status: 409 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = publishGeneratedPaperSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid publish configuration.",
        issues: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  const payload = generatedPaperPayloadSchema.parse(paper.generatedPayload);
  const totalMarks = Math.round(
    payload.questions.reduce((sum, q) => sum + q.maxMarks, 0)
  );

  const exam = await prisma.$transaction(async (tx) => {
    const createdExam = await tx.examination.create({
      data: {
        code: parsed.data.code.toUpperCase(),
        title: parsed.data.title,
        description: parsed.data.description,
        instructions: parsed.data.instructions,
        teacherId: session.user.id,
        durationMinutes: parsed.data.durationMinutes,
        startsAt: parsed.data.startsAt,
        endsAt: parsed.data.endsAt,
        status: ExamStatus.PUBLISHED,
        totalMarks,
        questions: {
          create: payload.questions.map((q, idx) => ({
            type: q.type as QuestionType,
            prompt: q.prompt,
            maxMarks: q.maxMarks,
            difficulty: q.difficulty as DifficultyLevel,
            explanation: q.explanation,
            order: idx + 1,
            ...(q.options && q.options.length > 0
              ? {
                  options: {
                    create: q.options.map((opt, optIdx) => ({
                      label: opt.label,
                      text: opt.text,
                      isCorrect: opt.isCorrect,
                      order: optIdx + 1,
                    })),
                  },
                }
              : {}),
            ...(q.rubric
              ? {
                  rubric: {
                    create: {
                      criteria: q.rubric.criteria,
                      sampleAnswer: q.rubric.sampleAnswer,
                    },
                  },
                }
              : {}),
          })),
        },
      },
    });

    await tx.generatedQuestionPaper.update({
      where: { id: paperId },
      data: {
        status: PaperGenerationStatus.PUBLISHED,
        examinationId: createdExam.id,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: session.user.id,
        action: "AI_PAPER_PUBLISHED",
        targetType: "Examination",
        targetId: createdExam.id,
        metadata: {
          paperId,
          totalMarks,
          questionCount: payload.questions.length,
        },
      },
    });

    return createdExam;
  });

  return NextResponse.json({ examination: exam }, { status: 201 });
}
