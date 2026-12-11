import { ExamStatus, UserRole } from "@prisma/client";
import {
  CalendarClock,
  History,
  LayoutDashboard,
  UserCog,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageSession } from "@/lib/auth/guards";
import { prisma } from "@/lib/db/prisma";

export default async function StudentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requirePageSession([UserRole.STUDENT]);

  const [upcomingExams, recentResults] = await Promise.all([
    prisma.examination.findMany({
      where: {
        status: {
          in: [ExamStatus.PUBLISHED, ExamStatus.SCHEDULED, ExamStatus.LIVE, ExamStatus.IN_PROGRESS],
        },
        endsAt: { gte: new Date() },
      },
      orderBy: { startsAt: "asc" },
      take: 3,
      select: { id: true, code: true, title: true, startsAt: true },
    }),
    prisma.examinationAttempt.findMany({
      where: {
        studentId: session.user.id,
        examination: { resultsPublished: true },
      },
      orderBy: { updatedAt: "desc" },
      take: 2,
      select: {
        id: true,
        examination: { select: { code: true, title: true } },
        updatedAt: true,
      },
    }),
  ]);

  const notifications = [
    ...upcomingExams.map((e) => ({
      id: `upcoming-${e.id}`,
      title: `${e.code} Scheduled`,
      detail: `${e.title} opens ${e.startsAt.toLocaleDateString()}`,
      time: "Upcoming",
      unread: true,
    })),
    ...recentResults.map((r) => ({
      id: `result-${r.id}`,
      title: `${r.examination.code} Results Published`,
      detail: `View your graded score & feedback for ${r.examination.title}`,
      time: r.updatedAt.toLocaleDateString(),
      unread: false,
    })),
  ];

  return (
    <AppShell
      portalLabel="Student Portal"
      roleBadge="Student"
      user={{
        name: session.user.name ?? "Student",
        email: session.user.email ?? "",
        subtitle: session.user.role,
      }}
      notifications={notifications}
      profileHref="/student/profile"
      navItems={[
        {
          label: "Dashboard",
          href: "/student",
          icon: <LayoutDashboard className="size-4" />,
        },
        {
          label: "Upcoming Exams",
          href: "/student/exams",
          icon: <CalendarClock className="size-4" />,
          badge: upcomingExams.length > 0 ? String(upcomingExams.length) : undefined,
        },
        {
          label: "Exam History & Results",
          href: "/student/history",
          icon: <History className="size-4" />,
        },
        {
          label: "Profile & Settings",
          href: "/student/profile",
          icon: <UserCog className="size-4" />,
        },
      ]}
    >
      {children}
    </AppShell>
  );
}
