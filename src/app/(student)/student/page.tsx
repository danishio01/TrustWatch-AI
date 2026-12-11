import Link from "next/link";
import { AttemptStatus, UserRole } from "@prisma/client";
import {
  ArrowRight,
  Award,
  CalendarClock,
  Camera,
  CheckCircle2,
  Clock,
  ShieldCheck,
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
import { getStudentDashboardExams } from "@/server/services/exam-service";

export default async function StudentDashboardPage() {
  const session = await requirePageSession([UserRole.STUDENT]);

  const [studentProfile, dashboard, attempts] = await Promise.all([
    prisma.studentProfile.findUnique({
      where: { userId: session.user.id },
      select: { usn: true, department: true, semester: true },
    }),
    getStudentDashboardExams(session.user.id),
    prisma.examinationAttempt.findMany({
      where: { studentId: session.user.id },
      orderBy: { submittedAt: "desc" },
      select: {
        id: true,
        status: true,
        submittedAt: true,
        totalScore: true,
        examination: {
          select: {
            code: true,
            title: true,
            totalMarks: true,
            resultsPublished: true,
          },
        },
      },
    }),
  ]);

  const completedAttempts = attempts.filter(
    (a) =>
      a.status === AttemptStatus.SUBMITTED ||
      a.status === AttemptStatus.FORCE_SUBMITTED
  );
  const publishedAttempts = completedAttempts.filter(
    (a) => a.examination.resultsPublished && a.totalScore !== null
  );
  const avgPct =
    publishedAttempts.length > 0
      ? Math.round(
          publishedAttempts.reduce((sum, a) => {
            const max = a.examination.totalMarks;
            return sum + (max > 0 ? ((a.totalScore ?? 0) / max) * 100 : 0);
          }, 0) / publishedAttempts.length
        )
      : null;

  const nextExam = dashboard.nextExam;
  const activeCount = dashboard.ongoing.length + dashboard.upcoming.length;
  const firstName = (session.user.name ?? "Student").split(" ")[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${firstName}`}
        description={
          studentProfile
            ? `${studentProfile.department} · ${studentProfile.semester} · USN: ${studentProfile.usn}`
            : session.user.email ?? "Student Portal"
        }
        actions={
          <Button asChild>
            <Link href="/student/exams">
              View All Exams
              <ArrowRight className="size-4" />
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Upcoming / Ongoing"
          value={String(activeCount)}
          subtitle={
            nextExam
              ? `Next: ${nextExam.code} on ${nextExam.startsAt.toLocaleDateString()}`
              : "No pending schedules"
          }
          icon={CalendarClock}
        />
        <StatCard
          title="Completed Attempts"
          value={String(completedAttempts.length)}
          subtitle={`${publishedAttempts.length} result(s) published`}
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          title="Average Score"
          value={avgPct !== null ? `${avgPct}%` : "—"}
          subtitle={
            publishedAttempts.length > 0
              ? `Across ${publishedAttempts.length} published exam(s)`
              : "Awaiting published results"
          }
          icon={Award}
        />
        <StatCard
          title="Privacy Guarantee"
          value="On-Device"
          subtitle="Browser-only CV · No video upload"
          icon={ShieldCheck}
          tone="success"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="min-w-0 lg:col-span-7">
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-4 space-y-0">
            <div className="min-w-0">
              <Badge
                variant={nextExam?.canJoin ? "success" : "default"}
                className="mb-2"
              >
                {nextExam?.canJoin
                  ? "Next Examination (Live Now)"
                  : "Next Examination"}
              </Badge>
              <CardTitle className="text-lg">
                {nextExam ? nextExam.title : "No Upcoming Assessments"}
              </CardTitle>
              <CardDescription className="mt-1">
                {nextExam
                  ? `${nextExam.code} · ${nextExam.teacherName}`
                  : "Check back later for newly published examinations."}
              </CardDescription>
            </div>
            {nextExam ? <Badge variant="secondary">{nextExam.category}</Badge> : null}
          </CardHeader>
          <CardContent className="space-y-4">
            {nextExam ? (
              <>
                <div className="grid gap-3 rounded-lg border border-border bg-secondary/40 p-3.5 text-xs sm:grid-cols-3">
                  <div>
                    <p className="text-muted-foreground">Schedule</p>
                    <p className="mt-1 font-medium text-foreground">
                      {nextExam.startsAt.toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Duration</p>
                    <p className="mt-1 font-mono font-medium text-foreground">
                      {nextExam.durationMinutes} mins ({nextExam.questionCount} Qs)
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Proctoring Mode</p>
                    <p className="mt-1 font-medium text-foreground">
                      Local AI Camera Check
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Camera className="size-3.5 text-primary" />
                    Requires desktop/laptop camera and fullscreen support.
                  </p>
                  <div className="flex items-center gap-2">
                    {nextExam.canJoin ? (
                      <Button size="sm" asChild>
                        <Link href={`/exam/${nextExam.id}`}>
                          {nextExam.attempt?.status === "IN_PROGRESS"
                            ? "Resume Exam"
                            : "Start Exam"}
                          <ArrowRight className="ml-1 size-3.5" />
                        </Link>
                      </Button>
                    ) : null}
                    <Button size="sm" variant="outline" asChild>
                      <Link href="/student/exams">Open Exam Portal</Link>
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <Button size="sm" variant="outline" asChild>
                <Link href="/student/history">View Past Results</Link>
              </Button>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:col-span-5">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-4 space-y-0">
            <div className="min-w-0">
              <CardTitle>Recent Submissions</CardTitle>
              <CardDescription>
                Your latest examination attempts and release status.
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/student/history">Details</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {attempts.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                You have not started any examinations yet.
              </p>
            ) : (
              attempts.slice(0, 4).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {item.examination.code}: {item.examination.title}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Clock className="size-3" />
                      {item.submittedAt
                        ? item.submittedAt.toLocaleDateString()
                        : item.status}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-sm font-semibold text-foreground">
                      {item.examination.resultsPublished &&
                      item.totalScore !== null
                        ? `${item.totalScore}/${item.examination.totalMarks}`
                        : "Pending"}
                    </p>
                    <Badge
                      variant={
                        item.examination.resultsPublished ? "success" : "secondary"
                      }
                      className="mt-1 text-[10px]"
                    >
                      {item.examination.resultsPublished
                        ? "Published"
                        : item.status}
                    </Badge>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
