import { NextResponse } from "next/server";
import { PaperGenerationStatus, UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { updateGeneratedPaperSchema } from "@/lib/validations/question-generation";

export async function GET(
  _request: Request,
  context: { params: Promise<{ paperId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  const { paperId } = await context.params;
  const paper = await prisma.generatedQuestionPaper.findUnique({
    where: { id: paperId },
    include: {
      material: { select: { id: true, title: true, fileName: true } },
    },
  });

  if (!paper) {
    return NextResponse.json({ error: "Paper not found." }, { status: 404 });
  }
  if (paper.teacherId !== session.user.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  return NextResponse.json({ paper });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ paperId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  const { paperId } = await context.params;
  const existing = await prisma.generatedQuestionPaper.findUnique({
    where: { id: paperId },
  });

  if (!existing) {
    return NextResponse.json({ error: "Paper not found." }, { status: 404 });
  }
  if (existing.teacherId !== session.user.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  if (existing.status === PaperGenerationStatus.PUBLISHED) {
    return NextResponse.json(
      { error: "Published papers cannot be modified here." },
      { status: 409 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = updateGeneratedPaperSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid paper update payload.",
        issues: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  const nextStatus = parsed.data.approve
    ? PaperGenerationStatus.APPROVED
    : PaperGenerationStatus.READY_FOR_REVIEW;

  const updated = await prisma.generatedQuestionPaper.update({
    where: { id: paperId },
    data: {
      ...(parsed.data.payload
        ? { generatedPayload: parsed.data.payload }
        : {}),
      status: nextStatus,
      ...(parsed.data.approve ? { approvedAt: new Date() } : {}),
    },
  });

  if (parsed.data.approve) {
    await prisma.auditLog.create({
      data: {
        actorId: session.user.id,
        action: "AI_PAPER_APPROVED",
        targetType: "GeneratedQuestionPaper",
        targetId: paperId,
      },
    });
  }

  return NextResponse.json({ paper: updated });
}
