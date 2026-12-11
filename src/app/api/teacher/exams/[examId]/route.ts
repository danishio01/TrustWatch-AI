import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { updateExamSchema } from "@/lib/validations/exams";
import {
  getTeacherExamDetail,
  updateTeacherExam,
} from "@/server/services/exam-service";
import { handleApiError } from "@/lib/http/api-error";

export async function GET(
  _request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) {
    return errorResponse!;
  }

  try {
    const { examId } = await context.params;
    const exam = await getTeacherExamDetail(examId, session.user.id);
    return NextResponse.json({ exam });
  } catch (error) {
    return handleApiError(error, "Unable to fetch examination.");
  }
}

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
    const parsed = updateExamSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Validation failed.",
          issues: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const exam = await updateTeacherExam(examId, session.user.id, parsed.data);
    return NextResponse.json({ exam });
  } catch (error) {
    return handleApiError(error, "Unable to update examination.");
  }
}
