import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/guards";
import {
  markExamCompleted,
  ServiceError,
} from "@/server/services/exam-service";
import { prisma } from "@/lib/db/prisma";

const completeExamSchema = z.object({
  forceEarlyCompletion: z.boolean().optional().default(false),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const { examId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const parsed = completeExamSchema.safeParse(body);
    const forceEarlyCompletion = parsed.success
      ? parsed.data.forceEarlyCompletion
      : false;

    const result = await markExamCompleted(examId, session.user.id, {
      forceEarlyCompletion,
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ServiceError) {
      if (error.statusCode === 409 && error.message.includes("currently taking")) {
        const { examId } = await context.params;
        const activeAttempts = await prisma.examinationAttempt.count({
          where: {
            examinationId: examId,
            status: { in: ["IN_PROGRESS", "PAUSED"] },
          },
        });
        return NextResponse.json(
          {
            error: error.message,
            activeAttempts,
            requiresEarlyTerminationConfirmation: true,
          },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    return NextResponse.json(
      { error: "Unable to mark examination as completed." },
      { status: 500 }
    );
  }
}
