import { UserRole } from "@prisma/client";
import { requirePageSession } from "@/lib/auth/guards";
import { StudentExamRunner } from "@/features/exams/student-exam-runner";

export default async function TakeExamPage({
  params,
}: {
  params: Promise<{ examId: string }>;
}) {
  await requirePageSession([UserRole.STUDENT]);
  const { examId } = await params;
  return <StudentExamRunner examId={examId} />;
}
