import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { getTeacherMonitoringSnapshot } from "@/server/services/proctoring-service";
import { handleApiError } from "@/lib/http/api-error";

export async function GET(
  _request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) {
    return errorResponse!;
  }

  try {
    const { examId } = await context.params;
    const snapshot = await getTeacherMonitoringSnapshot(
      session.user.id,
      examId
    );
    return NextResponse.json(snapshot);
  } catch (error) {
    return handleApiError(error, "Unable to load monitoring snapshot.");
  }
}
