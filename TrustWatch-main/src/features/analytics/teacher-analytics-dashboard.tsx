"use client";

import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import Link from "next/link";
import {
  Award,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Download,
  FileCheck2,
  Filter,
  ShieldAlert,
  Users,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import {
  EmptyState,
  ErrorState,
  TableSkeleton,
} from "@/components/shared/state-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ExamSummary {
  id: string;
  code: string;
  title: string;
  status: string;
  startsAt: string;
  endsAt: string;
  totalMarks: number;
  resultsPublished: boolean;
}

interface AnalyticsPayload {
  exams: ExamSummary[];
  selectedExamId: string | null;
  summary: {
    totalExams: number;
    totalAttempts: number;
    submittedAttempts: number;
    avgPercentage: number;
    highestPercentage: number;
    lowestPercentage: number;
    pendingEvaluations: number;
    reviewedEvaluations: number;
    totalIncidents: number;
    flaggedAttempts: number;
  };
  examComparisons: {
    examId: string;
    code: string;
    title: string;
    status: string;
    startsAt: string;
    totalMarks: number;
    participationCount: number;
    submittedCount: number;
    avgScore: number;
    avgPercentage: number;
    highestScore: number;
    lowestScore: number;
    incidents: number;
    evaluationCompletionPct: number;
  }[];
  questionPerformance: {
    questionId: string;
    order: number;
    label: string;
    type: string;
    difficulty: string;
    promptPreview: string;
    maxMarks: number;
    gradedCount: number;
    avgScore: number;
    avgPercentage: number;
  }[];
  incidentByType: { type: string; count: number }[];
  incidentBySeverity: { severity: string; count: number }[];
  riskDistribution: { level: string; count: number }[];
  studentPerformance: {
    items: {
      attemptId: string;
      studentName: string;
      studentEmail: string;
      usn: string;
      status: string;
      submittedAt: string | null;
      totalScore: number | null;
      maxMarks: number;
      percentage: number | null;
      evaluationStatus: string;
      riskLevel: string;
      suspicionScore: number;
      incidentCount: number;
    }[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
}

const RISK_COLORS: Record<string, string> = {
  NORMAL: "#10b981",
  LOW: "#3b82f6",
  MEDIUM: "#f59e0b",
  HIGH: "#f97316",
  CRITICAL: "#ef4444",
};

export function TeacherAnalyticsDashboard({
  scopedExamId,
  embedded = false,
}: {
  scopedExamId?: string;
  embedded?: boolean;
} = {}) {
  const [data, setData] = React.useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [selectedExamId, setSelectedExamId] = React.useState<string>(
    scopedExamId ?? ""
  );
  const [fromDate, setFromDate] = React.useState<string>("");
  const [toDate, setToDate] = React.useState<string>("");
  const [page, setPage] = React.useState<number>(1);
  const [reloadTick, setReloadTick] = React.useState(0);

  const triggerReload = () => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  };

  React.useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (selectedExamId) params.set("examId", selectedExamId);
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    params.set("page", String(page));
    params.set("pageSize", "10");

    fetch(`/api/teacher/analytics?${params.toString()}`)
      .then(async (res) => {
        const json = (await res.json()) as AnalyticsPayload & { error?: string };
        if (!res.ok) {
          throw new Error(json.error ?? "Failed to load analytics.");
        }
        if (active) {
          setError(null);
          setData(json);
          if (!selectedExamId && json.selectedExamId) {
            setSelectedExamId(json.selectedExamId);
          }
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load analytics."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedExamId, fromDate, toDate, page, reloadTick]);

  const activeExamId = scopedExamId || selectedExamId || data?.selectedExamId || "";

  const resetFilters = () => {
    setFromDate("");
    setToDate("");
    if (!scopedExamId) {
      setSelectedExamId("");
    }
    setPage(1);
    triggerReload();
  };

  return (
    <div className="space-y-6">
      {!embedded ? (
        <PageHeader
          title="Results & Analytics"
          description="Database-backed cohort performance, question diagnostics, integrity statistics, and exportable reports."
          actions={
            activeExamId ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" asChild>
                  <a
                    href={`/api/teacher/exams/${activeExamId}/export?type=summary`}
                    download
                  >
                    <Download className="size-4" />
                    Export Summary CSV
                  </a>
                </Button>
                <Button size="sm" asChild>
                  <a
                    href={`/api/teacher/exams/${activeExamId}/export?type=results`}
                    download
                  >
                    <Download className="size-4" />
                    Export Results CSV
                  </a>
                </Button>
              </div>
            ) : null
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm text-muted-foreground">
            Examination-scoped participation, performance, evaluation, and proctoring analytics.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeExamId ? (
              <>
                <Button variant="outline" size="sm" asChild>
                  <a
                    href={`/api/teacher/exams/${activeExamId}/export?type=summary`}
                    download
                  >
                    <Download className="size-4" />
                    Summary CSV
                  </a>
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <a
                    href={`/api/teacher/exams/${activeExamId}/export?type=results`}
                    download
                  >
                    <Download className="size-4" />
                    Results CSV
                  </a>
                </Button>
              </>
            ) : null}
            <Button variant="secondary" size="sm" asChild>
              <Link href="/teacher/analytics">
                <BarChart3 className="size-4" />
                Global Analytics
              </Link>
            </Button>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      {!embedded && (
      <Card>
        <CardContent className="pt-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 items-end">
            <div className="space-y-1.5">
              <Label htmlFor="analytics-exam-select">Selected Examination</Label>
              <select
                id="analytics-exam-select"
                value={activeExamId}
                onChange={(e) => {
                  setSelectedExamId(e.target.value);
                  setPage(1);
                }}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {(data?.exams ?? []).map((exam) => (
                  <option key={exam.id} value={exam.id}>
                    {exam.code} — {exam.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="analytics-from">From Date</Label>
              <Input
                id="analytics-from"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="analytics-to">To Date</Label>
              <Input
                id="analytics-to"
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="flex gap-2">
              <Button
                variant="outline"
                className="w-full"
                onClick={resetFilters}
              >
                <Filter className="size-4" />
                Reset Filters
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
      )}

      {loading && !data ? (
        <TableSkeleton rows={5} />
      ) : error ? (
        <ErrorState description={error} onRetry={triggerReload} />
      ) : !data || data.exams.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="No examinations found"
          description="Create and publish an examination or adjust your date filters to view analytics."
        />
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Participation"
              value={`${data.summary.submittedAttempts} / ${data.summary.totalAttempts}`}
              subtitle={`Across ${data.summary.totalExams} examination(s)`}
              icon={Users}
            />
            <StatCard
              title="Average Score"
              value={`${data.summary.avgPercentage}%`}
              subtitle={`High ${data.summary.highestPercentage}% · Low ${data.summary.lowestPercentage}%`}
              icon={Award}
              tone="success"
            />
            <StatCard
              title="Evaluations Reviewed"
              value={`${data.summary.reviewedEvaluations}`}
              subtitle={`${data.summary.pendingEvaluations} pending review`}
              icon={FileCheck2}
            />
            <StatCard
              title="Proctoring Signals"
              value={`${data.summary.totalIncidents}`}
              subtitle={`${data.summary.flaggedAttempts} high/critical attempt(s)`}
              icon={ShieldAlert}
              tone={data.summary.flaggedAttempts > 0 ? "warning" : "success"}
            />
          </div>

          {/* Charts Row */}
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="min-w-0 lg:col-span-7">
              <CardHeader>
                <CardTitle>Question-Wise Performance</CardTitle>
                <CardDescription>
                  Average percentage scored per question in the selected examination.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {data.questionPerformance.length === 0 ? (
                  <p className="py-12 text-center text-sm text-muted-foreground">
                    No questions or graded responses available for this exam yet.
                  </p>
                ) : (
                  <div className="h-64 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.questionPerformance}
                        margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          className="stroke-border"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 12 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          domain={[0, 100]}
                          tick={{ fontSize: 12 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={{
                            borderRadius: "0.5rem",
                            border: "1px solid var(--border)",
                            backgroundColor: "var(--card)",
                            color: "var(--foreground)",
                            fontSize: "12px",
                          }}
                        />
                        <Bar
                          dataKey="avgPercentage"
                          name="Avg Score %"
                          fill="#4f46e5"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="min-w-0 lg:col-span-5">
              <CardHeader>
                <CardTitle>Integrity Priority Distribution</CardTitle>
                <CardDescription>
                  Candidate distribution across suspicion priority tiers.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-64 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.riskDistribution}
                      margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        className="stroke-border"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="level"
                        tick={{ fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: "0.5rem",
                          border: "1px solid var(--border)",
                          backgroundColor: "var(--card)",
                          color: "var(--foreground)",
                          fontSize: "12px",
                        }}
                      />
                      <Bar dataKey="count" name="Candidates" radius={[4, 4, 0, 0]}>
                        {data.riskDistribution.map((entry) => (
                          <Cell
                            key={entry.level}
                            fill={RISK_COLORS[entry.level] ?? "#64748b"}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Incident Statistics & Examination Comparisons */}
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="min-w-0 lg:col-span-5">
              <CardHeader>
                <CardTitle>Suspicious Incident Breakdown</CardTitle>
                <CardDescription>
                  Detected proctoring signals grouped by event type and severity.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {data.incidentBySeverity.map((s) => (
                    <Badge key={s.severity} variant="secondary" className="font-mono">
                      {s.severity}: {s.count}
                    </Badge>
                  ))}
                </div>
                {data.incidentByType.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No proctoring incidents recorded for this examination.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {data.incidentByType.map((item) => (
                      <div
                        key={item.type}
                        className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm"
                      >
                        <span className="font-mono text-xs">{item.type}</span>
                        <Badge variant="outline" className="font-mono">
                          {item.count}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="min-w-0 lg:col-span-7">
              <CardHeader>
                <CardTitle>Examination Comparisons</CardTitle>
                <CardDescription>
                  Historical comparison across your examinations in the selected date window.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
                        <th className="pb-2.5 font-medium">Exam</th>
                        <th className="pb-2.5 font-medium">Attempts</th>
                        <th className="pb-2.5 font-medium">Avg %</th>
                        <th className="pb-2.5 font-medium">High / Low</th>
                        <th className="pb-2.5 font-medium">Incidents</th>
                        <th className="pb-2.5 font-medium">Reviewed</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.examComparisons.map((ex) => (
                        <tr key={ex.examId} className="hover:bg-secondary/40">
                          <td className="py-2.5 pr-3">
                            <p className="font-mono text-xs font-semibold text-primary">
                              {ex.code}
                            </p>
                            <p className="truncate max-w-[180px] text-xs text-muted-foreground">
                              {ex.title}
                            </p>
                          </td>
                          <td className="py-2.5 font-mono text-xs">
                            {ex.submittedCount}/{ex.participationCount}
                          </td>
                          <td className="py-2.5 font-mono text-xs font-semibold">
                            {ex.avgPercentage}%
                          </td>
                          <td className="py-2.5 font-mono text-xs text-muted-foreground">
                            {ex.highestScore} / {ex.lowestScore}
                          </td>
                          <td className="py-2.5 font-mono text-xs">
                            {ex.incidents}
                          </td>
                          <td className="py-2.5 font-mono text-xs">
                            {ex.evaluationCompletionPct}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Individual Student Performance (Paginated) */}
          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-4 space-y-0">
              <div>
                <CardTitle>Individual Student Performance</CardTitle>
                <CardDescription>
                  Showing {data.studentPerformance.items.length} of{" "}
                  {data.studentPerformance.total} candidate(s)
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.studentPerformance.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                >
                  <ChevronLeft className="size-4" />
                </Button>
                <span className="font-mono text-xs text-muted-foreground">
                  Page {data.studentPerformance.page} of{" "}
                  {data.studentPerformance.totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    data.studentPerformance.page >=
                    data.studentPerformance.totalPages
                  }
                  onClick={() => setPage((p) => p + 1)}
                  aria-label="Next page"
                >
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {data.studentPerformance.items.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No student attempts recorded for this examination yet.
                </p>
              ) : (
                <>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
                          <th className="pb-3 font-medium">Student</th>
                          <th className="pb-3 font-medium">USN</th>
                          <th className="pb-3 font-medium">Status</th>
                          <th className="pb-3 font-medium">Score</th>
                          <th className="pb-3 font-medium">Evaluation</th>
                          <th className="pb-3 font-medium">Priority</th>
                          <th className="pb-3 font-medium">Signals</th>
                          <th className="pb-3 font-medium text-right">Inspect</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {data.studentPerformance.items.map((row) => (
                          <tr
                            key={row.attemptId}
                            className="hover:bg-secondary/40"
                          >
                            <td className="py-3 pr-3">
                              <p className="font-medium text-foreground">
                                {row.studentName}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {row.studentEmail}
                              </p>
                            </td>
                            <td className="py-3 font-mono text-xs">
                              {row.usn}
                            </td>
                            <td className="py-3">
                              <Badge variant="secondary">{row.status}</Badge>
                            </td>
                            <td className="py-3 font-mono text-xs font-semibold">
                              {row.totalScore !== null
                                ? `${row.totalScore} / ${row.maxMarks} (${row.percentage}%)`
                                : "Pending"}
                            </td>
                            <td className="py-3">
                              <Badge variant="outline">
                                {row.evaluationStatus}
                              </Badge>
                            </td>
                            <td className="py-3">
                              <Badge
                                variant={
                                  row.riskLevel === "CRITICAL" ||
                                  row.riskLevel === "HIGH"
                                    ? "destructive"
                                    : row.riskLevel === "MEDIUM"
                                      ? "warning"
                                      : "success"
                                }
                              >
                                {row.riskLevel} ({row.suspicionScore})
                              </Badge>
                            </td>
                            <td className="py-3 font-mono text-xs">
                              {row.incidentCount}
                            </td>
                            <td className="py-3 text-right">
                              <Button variant="outline" size="sm" asChild>
                                <Link href={`/teacher/students/${row.attemptId}`}>
                                  Details
                                </Link>
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="space-y-3 md:hidden">
                    {data.studentPerformance.items.map((row) => (
                      <div
                        key={row.attemptId}
                        className="rounded-lg border border-border p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium text-foreground">
                              {row.studentName}
                            </p>
                            <p className="font-mono text-xs text-muted-foreground">
                              {row.usn}
                            </p>
                          </div>
                          <Badge
                            variant={
                              row.riskLevel === "CRITICAL" ||
                              row.riskLevel === "HIGH"
                                ? "destructive"
                                : row.riskLevel === "MEDIUM"
                                  ? "warning"
                                  : "success"
                            }
                          >
                            {row.riskLevel}
                          </Badge>
                        </div>
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span>{row.status}</span>
                          <span className="font-mono font-semibold text-foreground">
                            {row.totalScore !== null
                              ? `${row.totalScore}/${row.maxMarks} (${row.percentage}%)`
                              : "Pending"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
