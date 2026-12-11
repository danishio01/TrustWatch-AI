import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { publishExamResults } from "@/server/services/exam-service";
import { handleApiError } from "@/lib/http/api-error";

export async function POST(
  _request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const { examId } = await context.params;
    const exam = await publishExamResults(examId, session.user.id);
    return NextResponse.json({ exam });
  } catch (error) {
    return handleApiError(error, "Unable to publish examination results.");
  }
}
