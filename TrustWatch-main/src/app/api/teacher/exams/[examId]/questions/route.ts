import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { questionInputSchema } from "@/lib/validations/exams";
import { addTeacherQuestion } from "@/server/services/exam-service";
import { handleApiError } from "@/lib/http/api-error";

export async function POST(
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

    const question = await addTeacherQuestion(
      examId,
      session.user.id,
      parsed.data
    );
    return NextResponse.json({ question }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "Unable to add question.");
  }
}
