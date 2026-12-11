import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { saveAnswerSchema } from "@/lib/validations/exams";
import { saveStudentAnswer } from "@/server/services/exam-service";
import { handleApiError } from "@/lib/http/api-error";

export async function PUT(
  request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.STUDENT]);
  if (errorResponse || !session) {
    return errorResponse!;
  }

  try {
    const { examId } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = saveAnswerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid answer payload." },
        { status: 400 }
      );
    }

    const result = await saveStudentAnswer(
      examId,
      session.user.id,
      parsed.data
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "Unable to save answer.");
  }
}
