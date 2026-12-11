import { UserRole } from "@prisma/client";
import { requirePageSession } from "@/lib/auth/guards";
import { TeacherStudentPerformance } from "@/features/analytics/teacher-student-performance";

export default async function TeacherStudentPerformancePage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  await requirePageSession([UserRole.TEACHER]);
  const { attemptId } = await params;

  return <TeacherStudentPerformance attemptId={attemptId} />;
}
