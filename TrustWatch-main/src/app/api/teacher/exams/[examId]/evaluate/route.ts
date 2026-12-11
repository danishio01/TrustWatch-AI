import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { similarityConfigSchema } from "@/lib/validations/evaluation";
import { enqueueExamEvaluation } from "@/lib/queues/evaluation";

export async function POST(
  request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  const { examId } = await context.params;
  const exam = await prisma.examination.findUnique({
    where: { id: examId },
    select: {
      id: true,
      teacherId: true,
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

  if (
    exam.evaluationJobStatus === "QUEUED" ||
    exam.evaluationJobStatus === "PROCESSING"
  ) {
    return NextResponse.json(
      { error: "Evaluation job is already running for this examination." },
      { status: 409 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const parsed = similarityConfigSchema.safeParse(body);
  const threshold = parsed.success
    ? parsed.data.threshold
    : exam.similarityThreshold;

  await prisma.examination.update({
    where: { id: examId },
    data: { evaluationJobStatus: "QUEUED", similarityThreshold: threshold },
  });

  await enqueueExamEvaluation(examId, threshold);

  return NextResponse.json(
    { status: "QUEUED", examId, threshold },
    { status: 202 }
  );
}
