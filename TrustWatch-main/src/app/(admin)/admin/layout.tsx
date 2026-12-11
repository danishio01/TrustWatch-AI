import { UserRole } from "@prisma/client";
import {
  BookOpenCheck,
  LayoutDashboard,
  ScrollText,
  Settings,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageSession } from "@/lib/auth/guards";
import { prisma } from "@/lib/db/prisma";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requirePageSession([UserRole.ADMIN]);

  const recentLogs = await prisma.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 4,
    select: { id: true, action: true, targetType: true, createdAt: true },
  });

  const notifications = recentLogs.map((log) => ({
    id: log.id,
    title: log.action,
    detail: `Target: ${log.targetType}`,
    time: log.createdAt.toLocaleTimeString(),
    unread: false,
  }));

  return (
    <AppShell
      portalLabel="Admin Console"
      roleBadge="Admin"
      user={{
        name: session.user.name ?? "Administrator",
        email: session.user.email ?? "",
        subtitle: session.user.role,
      }}
      notifications={notifications}
      profileHref="/admin/settings"
      navItems={[
        {
          label: "Overview",
          href: "/admin",
          icon: <LayoutDashboard className="size-4" />,
        },
        {
          label: "Users & Roles",
          href: "/admin/users",
          icon: <Users className="size-4" />,
        },
        {
          label: "Examinations",
          href: "/admin/exams",
          icon: <BookOpenCheck className="size-4" />,
        },
        {
          label: "Audit Logs",
          href: "/admin/audit-logs",
          icon: <ScrollText className="size-4" />,
        },
        {
          label: "System Settings",
          href: "/admin/settings",
          icon: <Settings className="size-4" />,
        },
      ]}
    >
      {children}
    </AppShell>
  );
}
