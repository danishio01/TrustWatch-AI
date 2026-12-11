import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { classifyGeminiError } from "@/lib/gemini/client";
import { generateStudentAiFeedback } from "@/server/services/evaluation-service";
import { ServiceError } from "@/server/services/exam-service";

export async function POST(
  _request: Request,
  context: { params: Promise<{ examId: string; studentId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const { examId, studentId } = await context.params;
    const result = await generateStudentAiFeedback(
      examId,
      studentId,
      session.user.id
    );
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ServiceError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    const geminiError = classifyGeminiError(error);
    return NextResponse.json(
      { error: geminiError.message, code: geminiError.code },
      { status: geminiError.statusCode }
    );
  }
}
