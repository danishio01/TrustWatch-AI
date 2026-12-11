import TeacherLayout from "@/app/(teacher)/teacher/layout";

export default function EvaluationLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <TeacherLayout>{children}</TeacherLayout>;
}
