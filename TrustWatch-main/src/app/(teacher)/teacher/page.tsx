import Link from "next/link";
import { EvaluationStatus, RiskLevel, UserRole } from "@prisma/client";
import {
  Activity,
  ArrowRight,
  BarChart3,
  BookOpenCheck,
  FileCheck2,
  ShieldAlert,
  Sparkles,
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

export default async function TeacherDashboardPage() {
  const session = await requirePageSession([UserRole.TEACHER]);

  const [
    teacherProfile,
    exams,
    flaggedAttempts,
    pendingEvaluations,
    paperDraftsCount,
    recentAttempts,
  ] = await Promise.all([
    prisma.teacherProfile.findUnique({
      where: { userId: session.user.id },
      select: { department: true, designation: true },
    }),
    prisma.examination.findMany({
      where: { teacherId: session.user.id },
      orderBy: { startsAt: "desc" },
      select: {
        id: true,
        code: true,
        title: true,
        status: true,
        _count: { select: { attempts: true } },
      },
    }),
    prisma.examinationAttempt.count({
      where: {
        examination: { teacherId: session.user.id },
        riskLevel: { in: [RiskLevel.HIGH, RiskLevel.CRITICAL] },
      },
    }),
    prisma.evaluation.count({
      where: {
        status: { not: EvaluationStatus.REVIEWED },
        answer: { attempt: { examination: { teacherId: session.user.id } } },
      },
    }),
    prisma.generatedQuestionPaper.count({
      where: { teacherId: session.user.id },
    }),
    prisma.examinationAttempt.findMany({
      where: { examination: { teacherId: session.user.id } },
      orderBy: [{ suspicionScore: { score: "desc" } }, { updatedAt: "desc" }],
      take: 6,
      select: {
        id: true,
        riskLevel: true,
        status: true,
        student: {
          select: {
            name: true,
            studentProfile: { select: { usn: true } },
          },
        },
        examination: { select: { code: true } },
        suspicionScore: { select: { score: true, eventCount: true, riskLevel: true } },
      },
    }),
  ]);

  const publishedCount = exams.filter(
    (e) =>
      e.status === "PUBLISHED" ||
      e.status === "LIVE" ||
      e.status === "IN_PROGRESS"
  ).length;
  const draftCount = exams.filter((e) => e.status === "DRAFT").length;
  const completedCount = exams.filter((e) => e.status === "COMPLETED").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Faculty Overview"
        description={
          teacherProfile
            ? `${teacherProfile.designation} · ${teacherProfile.department}`
            : session.user.email ?? "Faculty Console"
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href="/teacher/analytics">
                <BarChart3 className="size-4" />
                Analytics
              </Link>
            </Button>
            <Button asChild>
              <Link href="/teacher/exams">
                Manage Examinations
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Managed Exams"
          value={String(exams.length)}
          subtitle={`${publishedCount} active · ${draftCount} draft · ${completedCount} completed`}
          icon={BookOpenCheck}
        />
        <StatCard
          title="Flagged Candidates"
          value={String(flaggedAttempts)}
          subtitle="High or Critical priority tier"
          icon={ShieldAlert}
          tone={flaggedAttempts > 0 ? "warning" : "success"}
        />
        <StatCard
          title="Pending AI Reviews"
          value={String(pendingEvaluations)}
          subtitle="Descriptive answers awaiting sign-off"
          icon={FileCheck2}
        />
        <StatCard
          title="AI Paper Drafts"
          value={String(paperDraftsCount)}
          subtitle="Generated from study PDFs"
          icon={Sparkles}
          tone="success"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="min-w-0 lg:col-span-6">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-4 space-y-0">
            <div className="min-w-0">
              <CardTitle>Recent Examinations</CardTitle>
              <CardDescription>
                Quick overview of your assessments and participation.
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/teacher/exams">View All</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {exams.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No examinations created yet. Create your first exam to begin.
              </p>
            ) : (
              exams.slice(0, 5).map((exam) => (
                <Link
                  key={exam.id}
                  href={`/teacher/exams/${exam.id}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 transition-colors hover:bg-secondary/40"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      <span className="font-mono text-xs text-primary mr-2">
                        {exam.code}
                      </span>
                      {exam.title}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {exam._count.attempts} attempt(s)
                    </p>
                  </div>
                  <Badge variant="secondary">{exam.status}</Badge>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:col-span-6">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-4 space-y-0">
            <div className="min-w-0">
              <CardTitle>Priority Monitoring Queue</CardTitle>
              <CardDescription>
                Candidates ranked by suspicion priority score across your exams.
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/teacher/monitoring">
                <Activity className="size-4" />
                Live Console
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {recentAttempts.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No student attempts recorded yet.
              </p>
            ) : (
              recentAttempts.map((item) => {
                const risk = item.suspicionScore?.riskLevel ?? item.riskLevel;
                const score = item.suspicionScore?.score ?? 0;
                const eventCount = item.suspicionScore?.eventCount ?? 0;
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">
                        {item.student.name}{" "}
                        <span className="font-mono text-xs text-muted-foreground">
                          ({item.student.studentProfile?.usn ?? "—"})
                        </span>
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {item.examination.code} · {item.status} · {eventCount} signal(s)
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono text-xs font-semibold">
                        {score}
                      </span>
                      <Badge
                        variant={
                          risk === "CRITICAL" || risk === "HIGH"
                            ? "destructive"
                            : risk === "MEDIUM"
                              ? "warning"
                              : "success"
                        }
                      >
                        {risk}
                      </Badge>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
