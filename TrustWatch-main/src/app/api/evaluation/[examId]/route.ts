import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { getExamEvaluationRoster } from "@/server/services/evaluation-service";
import { ServiceError } from "@/server/services/exam-service";

export async function GET(
  request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const { examId } = await context.params;
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") ?? undefined;
    const statusParam = searchParams.get("status") ?? "ALL";
    const statusFilter =
      statusParam === "PENDING" ||
      statusParam === "IN_PROGRESS" ||
      statusParam === "COMPLETED"
        ? statusParam
        : "ALL";
    const page = Number(searchParams.get("page") ?? "1") || 1;
    const pageSize = Number(searchParams.get("pageSize") ?? "25") || 25;

    const data = await getExamEvaluationRoster(examId, session.user.id, {
      search,
      statusFilter,
      page,
      pageSize,
    });
    return NextResponse.json(data);
  } catch (error) {
    if (error instanceof ServiceError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    return NextResponse.json(
      { error: "Failed to load student evaluation roster." },
      { status: 500 }
    );
  }
}
