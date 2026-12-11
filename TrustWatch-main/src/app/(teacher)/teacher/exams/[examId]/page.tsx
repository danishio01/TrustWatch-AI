import { Suspense } from "react";
import { TeacherExamBuilder } from "@/features/exams/teacher-exam-builder";

export default async function TeacherExamDetailPage({
  params,
}: {
  params: Promise<{ examId: string }>;
}) {
  const { examId } = await params;
  return (
    <Suspense>
      <TeacherExamBuilder examId={examId} />
    </Suspense>
  );
}
