import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { startOrResumeStudentAttempt } from "@/server/services/exam-service";
import { handleApiError } from "@/lib/http/api-error";

export async function POST(
  _request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.STUDENT]);
  if (errorResponse || !session) {
    return errorResponse!;
  }

  try {
    const { examId } = await context.params;
    const payload = await startOrResumeStudentAttempt(examId, session.user.id);
    return NextResponse.json(payload);
  } catch (error) {
    return handleApiError(error, "Unable to start examination attempt.");
  }
}
