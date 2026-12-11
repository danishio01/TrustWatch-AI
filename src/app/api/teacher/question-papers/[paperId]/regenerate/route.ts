import { NextResponse } from "next/server";
import { z } from "zod";
import { PaperGenerationStatus, UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import {
  generatedPaperPayloadSchema,
  generatePaperRequestSchema,
} from "@/lib/validations/question-generation";
import { regenerateSingleQuestion } from "@/lib/gemini/question-generator";
import { enqueueQuestionGenerationJob } from "@/lib/queues/question-generation";

const regenerateSchema = z.object({
  mode: z.enum(["SINGLE", "ALL"]).default("SINGLE"),
  questionIndex: z.number().int().min(0).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ paperId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  const { paperId } = await context.params;
  const paper = await prisma.generatedQuestionPaper.findUnique({
    where: { id: paperId },
    include: { material: true },
  });

  if (!paper) {
    return NextResponse.json({ error: "Paper not found." }, { status: 404 });
  }
  if (paper.teacherId !== session.user.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  if (paper.status === PaperGenerationStatus.PUBLISHED) {
    return NextResponse.json(
      { error: "Cannot regenerate a published paper." },
      { status: 409 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const parsed = regenerateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid regeneration request." },
      { status: 400 }
    );
  }

  if (parsed.data.mode === "ALL") {
    const updated = await prisma.generatedQuestionPaper.update({
      where: { id: paperId },
      data: {
        status: PaperGenerationStatus.QUEUED,
        errorMessage: null,
        approvedAt: null,
      },
    });
    await enqueueQuestionGenerationJob(paperId);
    return NextResponse.json({ paper: updated, queued: true });
  }

  if (parsed.data.questionIndex === undefined) {
    return NextResponse.json(
      { error: "questionIndex is required for SINGLE regeneration." },
      { status: 400 }
    );
  }

  const payload = generatedPaperPayloadSchema.parse(paper.generatedPayload);
  const target = payload.questions[parsed.data.questionIndex];
  if (!target) {
    return NextResponse.json(
      { error: "Question index out of range." },
      { status: 400 }
    );
  }

  const config = generatePaperRequestSchema.parse(paper.promptConfig);

  let pdfText = "";
  if (paper.material) {
    pdfText = paper.material.extractedText?.trim() ?? "";
    if (!pdfText) {
      return NextResponse.json(
        {
          error:
            "Extracted text is missing for this study material. Please re-upload the PDF.",
        },
        { status: 400 }
      );
    }
  }

  const combinedText = [pdfText, config.sourceText ?? ""]
    .map((s) => s.trim())
    .filter(Boolean)
    .join("\n\n---\n\n");

  if (!combinedText) {
    return NextResponse.json(
      { error: "Source study material or text is no longer available." },
      { status: 404 }
    );
  }

  const replacement = await regenerateSingleQuestion(combinedText, config, target);

  const nextQuestions = [...payload.questions];
  nextQuestions[parsed.data.questionIndex] = replacement;

  const updated = await prisma.generatedQuestionPaper.update({
    where: { id: paperId },
    data: {
      generatedPayload: { ...payload, questions: nextQuestions },
      status: PaperGenerationStatus.READY_FOR_REVIEW,
      approvedAt: null,
    },
  });

  return NextResponse.json({ paper: updated });
}
