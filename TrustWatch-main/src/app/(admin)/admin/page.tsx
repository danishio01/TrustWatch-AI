import Link from "next/link";
import { AttemptStatus, UserRole } from "@prisma/client";
import {
  Activity,
  ArrowRight,
  BookOpenCheck,
  Download,
  ScrollText,
  ShieldCheck,
  Users,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requirePageSession } from "@/lib/auth/guards";
import { prisma } from "@/lib/db/prisma";

export default async function AdminDashboardPage() {
  await requirePageSession([UserRole.ADMIN]);

  const [
    totalUsers,
    activeUsers,
    studentCount,
    teacherCount,
    totalExams,
    totalAttempts,
    submittedAttempts,
    totalEvents,
    totalAuditLogs,
    recentLogs,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { isActive: true } }),
    prisma.user.count({ where: { role: UserRole.STUDENT } }),
    prisma.user.count({ where: { role: UserRole.TEACHER } }),
    prisma.examination.count(),
    prisma.examinationAttempt.count(),
    prisma.examinationAttempt.count({
      where: {
        status: {
          in: [AttemptStatus.SUBMITTED, AttemptStatus.FORCE_SUBMITTED],
        },
      },
    }),
    prisma.proctoringEvent.count(),
    prisma.auditLog.count(),
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      include: {
        actor: { select: { name: true, email: true, role: true } },
      },
    }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Administration Overview"
        description="Platform-wide directory statistics, examination activity, and immutable audit trail."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <a href="/api/admin/export/audit" download>
                <Download className="size-4" />
                Export Audit CSV
              </a>
            </Button>
            <Button asChild>
              <Link href="/admin/users">
                Manage Users
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Registered Users"
          value={String(totalUsers)}
          subtitle={`${studentCount} students · ${teacherCount} teachers · ${activeUsers} active`}
          icon={Users}
        />
        <StatCard
          title="Examinations"
          value={String(totalExams)}
          subtitle={`${submittedAttempts}/${totalAttempts} attempts submitted`}
          icon={BookOpenCheck}
        />
        <StatCard
          title="Proctoring Signals"
          value={String(totalEvents)}
          subtitle="Deduplicated telemetry events"
          icon={Activity}
        />
        <StatCard
          title="Audit Events"
          value={String(totalAuditLogs)}
          subtitle="Immutable security & admin log"
          icon={ScrollText}
          tone="success"
        />
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-4 space-y-0">
          <div>
            <CardTitle>Recent Audit Trail</CardTitle>
            <CardDescription>
              High-sensitivity authentication, role management, and proctoring actions.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link href="/admin/audit-logs">View All Logs</Link>
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {recentLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No audit log entries recorded yet.
            </p>
          ) : (
            recentLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-col gap-2 rounded-lg border border-border p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="font-mono">
                      {log.action}
                    </Badge>
                    <span className="text-sm font-medium text-foreground">
                      {log.actor?.name ?? "System"}
                    </span>
                    {log.actor?.role ? (
                      <Badge variant="outline" className="text-[10px]">
                        {log.actor.role}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="font-mono text-xs text-muted-foreground">
                    Target: {log.targetType}
                    {log.targetId ? ` (${log.targetId})` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <ShieldCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="font-mono">
                    {log.createdAt.toLocaleString()}
                  </span>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
