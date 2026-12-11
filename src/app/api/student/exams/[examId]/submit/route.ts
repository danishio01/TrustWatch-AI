import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { submitStudentAttempt } from "@/server/services/exam-service";
import { handleApiError } from "@/lib/http/api-error";

export async function POST(
  request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.STUDENT]);
  if (errorResponse || !session) {
    return errorResponse!;
  }

  try {
    const { examId } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      autoSubmitted?: boolean;
    };
    const result = await submitStudentAttempt(
      examId,
      session.user.id,
      Boolean(body?.autoSubmitted)
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "Unable to submit examination.");
  }
}
