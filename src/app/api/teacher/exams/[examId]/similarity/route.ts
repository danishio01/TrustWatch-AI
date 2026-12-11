import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { similarityConfigSchema } from "@/lib/validations/evaluation";
import { enqueueSimilarityScan } from "@/lib/queues/evaluation";

export async function POST(
  request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  const { examId } = await context.params;
  const exam = await prisma.examination.findUnique({
    where: { id: examId },
    select: { id: true, teacherId: true },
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

  const body = await request.json().catch(() => ({}));
  const parsed = similarityConfigSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Threshold must be between 0.30 and 0.98." },
      { status: 400 }
    );
  }

  await prisma.examination.update({
    where: { id: examId },
    data: {
      evaluationJobStatus: "QUEUED",
      similarityThreshold: parsed.data.threshold,
    },
  });

  await enqueueSimilarityScan(examId, parsed.data.threshold);

  return NextResponse.json(
    { status: "QUEUED", threshold: parsed.data.threshold },
    { status: 202 }
  );
}
