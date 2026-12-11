import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { classifyGeminiError } from "@/lib/gemini/client";
import { questionSuggestionSchema } from "@/lib/validations/evaluation";
import { generateQuestionAiSuggestion } from "@/server/services/evaluation-service";
import { ServiceError } from "@/server/services/exam-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const { examId } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = questionSuggestionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const result = await generateQuestionAiSuggestion(
      examId,
      session.user.id,
      parsed.data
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
