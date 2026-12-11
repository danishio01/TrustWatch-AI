import { UserRole } from "@prisma/client";
import { requirePageSession } from "@/lib/auth/guards";
import { ExamEvaluationRosterClient } from "@/features/evaluation/exam-evaluation-roster-client";

export default async function ExamEvaluationRosterPage({
  params,
}: {
  params: Promise<{ examId: string }>;
}) {
  await requirePageSession([UserRole.TEACHER]);
  const { examId } = await params;
  return <ExamEvaluationRosterClient examId={examId} />;
}
