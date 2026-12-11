import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { questionInputSchema } from "@/lib/validations/exams";
import {
  deleteTeacherQuestion,
  updateTeacherQuestion,
} from "@/server/services/exam-service";
import { handleApiError } from "@/lib/http/api-error";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ examId: string; questionId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) {
    return errorResponse!;
  }

  try {
    const { examId, questionId } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = questionInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Question validation failed.",
          issues: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const question = await updateTeacherQuestion(
      examId,
      questionId,
      session.user.id,
      parsed.data
    );
    return NextResponse.json({ question });
  } catch (error) {
    return handleApiError(error, "Unable to update question.");
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ examId: string; questionId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) {
    return errorResponse!;
  }

  try {
    const { examId, questionId } = await context.params;
    await deleteTeacherQuestion(examId, questionId, session.user.id);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return handleApiError(error, "Unable to delete question.");
  }
}
