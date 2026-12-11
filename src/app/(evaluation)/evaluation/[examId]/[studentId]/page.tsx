import { UserRole } from "@prisma/client";
import { requirePageSession } from "@/lib/auth/guards";
import { StudentEvaluationWorkspaceClient } from "@/features/evaluation/student-evaluation-workspace-client";

export default async function StudentEvaluationWorkspacePage({
  params,
}: {
  params: Promise<{ examId: string; studentId: string }>;
}) {
  await requirePageSession([UserRole.TEACHER]);
  const { examId, studentId } = await params;
  return (
    <StudentEvaluationWorkspaceClient examId={examId} studentId={studentId} />
  );
}
