import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { getStudentEvaluationWorkspace } from "@/server/services/evaluation-service";
import { ServiceError } from "@/server/services/exam-service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ examId: string; studentId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const { examId, studentId } = await context.params;
    const data = await getStudentEvaluationWorkspace(
      examId,
      studentId,
      session.user.id
    );
    return NextResponse.json(data);
  } catch (error) {
    if (error instanceof ServiceError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    return NextResponse.json(
      { error: "Failed to load student evaluation workspace." },
      { status: 500 }
    );
  }
}
