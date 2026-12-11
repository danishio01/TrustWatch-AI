import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { completeExamEvaluation } from "@/server/services/evaluation-service";
import { ServiceError } from "@/server/services/exam-service";

export async function POST(
  _request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const { examId } = await context.params;
    const updated = await completeExamEvaluation(examId, session.user.id);
    return NextResponse.json({
      id: updated.id,
      evaluationJobStatus: updated.evaluationJobStatus,
      resultsPublished: updated.resultsPublished,
    });
  } catch (error) {
    if (error instanceof ServiceError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    return NextResponse.json(
      { error: "Failed to complete evaluation." },
      { status: 500 }
    );
  }
}
