import { NextResponse } from "next/server";
import { UserRole, type ExamStatus } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { examStatusTransitionSchema } from "@/lib/validations/exams";
import { transitionExamStatus } from "@/server/services/exam-service";
import { handleApiError } from "@/lib/http/api-error";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) {
    return errorResponse!;
  }

  try {
    const { examId } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = examStatusTransitionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid examination status." },
        { status: 400 }
      );
    }

    const exam = await transitionExamStatus(
      examId,
      session.user.id,
      parsed.data.status as ExamStatus
    );
    return NextResponse.json({ exam });
  } catch (error) {
    return handleApiError(error, "Unable to update examination status.");
  }
}
