import { UserRole } from "@prisma/client";
import {
  Activity,
  BarChart3,
  BookOpenCheck,
  LayoutDashboard,
  Settings,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageSession } from "@/lib/auth/guards";
import { prisma } from "@/lib/db/prisma";

export default async function TeacherLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requirePageSession([UserRole.TEACHER]);

  const [pendingEvalCount, recentPapers] = await Promise.all([
    prisma.examination.count({
      where: {
        teacherId: session.user.id,
        status: "COMPLETED",
        resultsPublished: false,
      },
    }),
    prisma.generatedQuestionPaper.findMany({
      where: { teacherId: session.user.id },
      orderBy: { updatedAt: "desc" },
      take: 3,
      select: { id: true, status: true, updatedAt: true },
    }),
  ]);

  const notifications = [
    ...(pendingEvalCount > 0
      ? [
          {
            id: "pending-evals",
            title: "Evaluations Awaiting Review",
            detail: `${pendingEvalCount} answer evaluation(s) need teacher verification.`,
            time: "Action needed",
            unread: true,
          },
        ]
      : []),
    ...recentPapers.map((p) => ({
      id: `paper-${p.id}`,
      title: `AI Paper: ${p.status}`,
      detail: `Question paper draft updated.`,
      time: p.updatedAt.toLocaleDateString(),
      unread: p.status === "READY_FOR_REVIEW",
    })),
  ];

  return (
    <AppShell
      portalLabel="Teacher Console"
      roleBadge="Faculty"
      user={{
        name: session.user.name ?? "Faculty",
        email: session.user.email ?? "",
        subtitle: session.user.role,
      }}
      notifications={notifications}
      profileHref="/teacher/settings"
      navItems={[
        {
          label: "Dashboard",
          href: "/teacher",
          icon: <LayoutDashboard className="size-4" />,
        },
        {
          label: "Examinations",
          href: "/teacher/exams",
          icon: <BookOpenCheck className="size-4" />,
          badge: pendingEvalCount > 0 ? String(pendingEvalCount) : undefined,
        },
        {
          label: "AI Question Bank",
          href: "/teacher/question-bank",
          icon: <Sparkles className="size-4" />,
        },
        {
          label: "Live Monitoring",
          href: "/teacher/monitoring",
          icon: <Activity className="size-4" />,
        },
        {
          label: "Results & Analytics",
          href: "/teacher/analytics",
          icon: <BarChart3 className="size-4" />,
        },
        {
          label: "Profile & Settings",
          href: "/teacher/settings",
          icon: <Settings className="size-4" />,
        },
      ]}
    >
      {children}
    </AppShell>
  );
}
