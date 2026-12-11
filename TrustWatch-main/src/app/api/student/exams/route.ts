import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { getStudentDashboardExams } from "@/server/services/exam-service";
import { handleApiError } from "@/lib/http/api-error";

export async function GET() {
  const { session, errorResponse } = await requireApiSession([UserRole.STUDENT]);
  if (errorResponse || !session) {
    return errorResponse!;
  }

  try {
    const dashboard = await getStudentDashboardExams(session.user.id);
    return NextResponse.json({
      exams: dashboard.exams,
      groups: {
        nextExam: dashboard.nextExam,
        ongoing: dashboard.ongoing,
        upcoming: dashboard.upcoming,
        completed: dashboard.completed,
        missed: dashboard.missed,
      },
    });
  } catch (error) {
    return handleApiError(error, "Unable to list examinations.");
  }
}
