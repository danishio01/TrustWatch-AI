import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { manualEvaluationBatchSchema } from "@/lib/validations/evaluation";
import { saveStudentManualEvaluations } from "@/server/services/evaluation-service";
import { ServiceError } from "@/server/services/exam-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ examId: string; studentId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const { examId, studentId } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = manualEvaluationBatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid manual evaluation payload." },
        { status: 400 }
      );
    }

    const result = await saveStudentManualEvaluations(
      examId,
      studentId,
      session.user.id,
      parsed.data.evaluations
    );
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ServiceError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    return NextResponse.json(
      { error: "Failed to save manual evaluation." },
      { status: 500 }
    );
  }
}
