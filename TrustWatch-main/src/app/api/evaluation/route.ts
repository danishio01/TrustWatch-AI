import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import {
  listEvaluationExams,
  type EvaluationExamFilter,
} from "@/server/services/evaluation-service";
import { ServiceError } from "@/server/services/exam-service";

const VALID_FILTERS = new Set<EvaluationExamFilter>([
  "ALL",
  "PENDING_EVALUATION",
  "IN_PROGRESS",
  "COMPLETED",
  "PUBLISHED",
]);

export async function GET(request: Request) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const { searchParams } = new URL(request.url);
    const rawFilter = (searchParams.get("filter") ?? "ALL") as EvaluationExamFilter;
    const filter = VALID_FILTERS.has(rawFilter) ? rawFilter : "ALL";
    const data = await listEvaluationExams(session.user.id, filter);
    return NextResponse.json(data);
  } catch (error) {
    if (error instanceof ServiceError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    return NextResponse.json(
      { error: "Failed to load evaluation examinations." },
      { status: 500 }
    );
  }
}
