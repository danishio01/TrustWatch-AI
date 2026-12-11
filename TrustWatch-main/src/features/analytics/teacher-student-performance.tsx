"use client";

import * as React from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  ShieldAlert,
  UserCheck,
  XCircle,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { ErrorState, TableSkeleton } from "@/components/shared/state-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface StudentPerformancePayload {
  student: {
    id: string;
    name: string;
    email: string;
    usn: string;
    department: string;
    semester: string;
  };
  examination: {
    id: string;
    code: string;
    title: string;
    totalMarks: number;
    resultsPublished: boolean;
  };
  attempt: {
    id: string;
    status: string;
    startedAt: string | null;
    submittedAt: string | null;
    marksObtained: number;
    totalMarks: number;
    percentage: number;
    riskLevel: string;
    suspicionScore: number;
  };
  splitSummary: {
    objectiveMarksObtained: number;
    objectiveMaxMarks: number;
    descriptiveMarksObtained: number;
    descriptiveMaxMarks: number;
  };
  improvementAreas: string[];
  questionBreakdown: {
    questionId: string;
    order: number;
    label: string;
    type: string;
    difficulty: string;
    prompt: string;
    maxMarks: number;
    marksObtained: number;
    isObjective: boolean;
    isCorrect: boolean | null;
    studentResponse: string;
    correctAnswer: string | null;
    evaluation: {
      id: string;
      status: string;
      aiScore: number | null;
      finalScore: number | null;
      confidence: number | null;
      aiFeedback: string | null;
      teacherNotes: string | null;
      missingConcepts: string[];
      strengths: string[];
      weaknesses: string[];
      amendments: {
        id: string;
        originalScore: number;
        correctedScore: number;
        reason: string;
        createdAt: string;
        amendedBy: { name: string };
      }[];
    } | null;
  }[];
  proctoringEvents: {
    id: string;
    type: string;
    severity: string;
    durationMs: number | null;
    confidence: number | null;
    serverReceivedAt: string;
  }[];
  historicalPerformance: {
    attemptId: string;
    code: string;
    title: string;
    score: number;
    maxMarks: number;
    percentage: number;
  }[];
}

export function TeacherStudentPerformance({
  attemptId,
}: {
  attemptId: string;
}) {
  const [data, setData] = React.useState<StudentPerformancePayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);

  React.useEffect(() => {
    let active = true;
    fetch(`/api/teacher/students/${attemptId}`)
      .then(async (res) => {
        const json = (await res.json()) as StudentPerformancePayload & {
          error?: string;
        };
        if (!res.ok) {
          throw new Error(json.error ?? "Failed to load student performance.");
        }
        if (active) {
          setError(null);
          setData(json);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load student performance."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attemptId, reloadTick]);

  if (loading) return <TableSkeleton rows={5} />;
  if (error || !data) {
    return (
      <ErrorState
        description={error ?? "Unable to load student performance."}
        onRetry={() => {
          setLoading(true);
          setReloadTick((t) => t + 1);
        }}
      />
    );
  }

  const objPct =
    data.splitSummary.objectiveMaxMarks > 0
      ? Math.round(
          (data.splitSummary.objectiveMarksObtained /
            data.splitSummary.objectiveMaxMarks) *
            100
        )
      : 0;
  const descPct =
    data.splitSummary.descriptiveMaxMarks > 0
      ? Math.round(
          (data.splitSummary.descriptiveMarksObtained /
            data.splitSummary.descriptiveMaxMarks) *
            100
        )
      : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${data.student.name} · ${data.student.usn}`}
        description={`${data.examination.code} — ${data.examination.title} · ${data.student.department} (${data.student.semester})`}
        badge={data.attempt.status}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/teacher/analytics">
                <ArrowLeft className="size-4" />
                Back to Analytics
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/teacher/evaluation">Review &amp; Grade Answers</Link>
            </Button>
          </div>
        }
      />

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Score"
          value={`${data.attempt.marksObtained} / ${data.attempt.totalMarks}`}
          subtitle={`${data.attempt.percentage}% overall`}
          icon={Award}
          tone="success"
        />
        <StatCard
          title="Objective Score"
          value={`${data.splitSummary.objectiveMarksObtained} / ${data.splitSummary.objectiveMaxMarks}`}
          subtitle={`${objPct}% accuracy`}
          icon={CheckCircle2}
        />
        <StatCard
          title="Descriptive Score"
          value={`${data.splitSummary.descriptiveMarksObtained} / ${data.splitSummary.descriptiveMaxMarks}`}
          subtitle={`${descPct}% rubric score`}
          icon={UserCheck}
        />
        <StatCard
          title="Proctoring Priority"
          value={`${data.attempt.riskLevel} (${data.attempt.suspicionScore})`}
          subtitle={`${data.proctoringEvents.length} incident signal(s)`}
          icon={ShieldAlert}
          tone={
            data.attempt.riskLevel === "HIGH" ||
            data.attempt.riskLevel === "CRITICAL"
              ? "destructive"
              : "default"
          }
        />
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="min-w-0 lg:col-span-7">
          <CardHeader>
            <CardTitle>Question-Wise Marks</CardTitle>
            <CardDescription>
              Marks obtained vs. maximum marks per question.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.questionBreakdown}
                  margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    className="stroke-border"
                    vertical={false}
                  />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar
                    dataKey="maxMarks"
                    name="Max Marks"
                    fill="#cbd5e1"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="marksObtained"
                    name="Obtained"
                    fill="#4338ca"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:col-span-5">
          <CardHeader>
            <CardTitle>Historical Performance &amp; Gaps</CardTitle>
            <CardDescription>
              Past attempts across your examinations &amp; missing concepts.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              {data.historicalPerformance.map((h) => (
                <div
                  key={h.attemptId}
                  className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-xs"
                >
                  <span className="font-mono font-semibold text-primary">
                    {h.code}
                  </span>
                  <span className="truncate px-2 text-muted-foreground">
                    {h.title}
                  </span>
                  <span className="font-mono font-semibold">
                    {h.score}/{h.maxMarks} ({h.percentage}%)
                  </span>
                </div>
              ))}
            </div>

            {data.improvementAreas.length > 0 ? (
              <div className="space-y-1.5 border-t border-border pt-3">
                <p className="text-xs font-semibold text-foreground">
                  Areas Requiring Improvement
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {data.improvementAreas.map((area) => (
                    <Badge key={area} variant="warning" className="text-[11px]">
                      {area}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {/* Question-by-Question Detailed Inspection */}
      <Card>
        <CardHeader>
          <CardTitle>Question-Wise Answer &amp; Evaluation Breakdown</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {data.questionBreakdown.map((q) => (
            <div
              key={q.questionId}
              className="rounded-xl border border-border p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="font-mono">
                    {q.label}
                  </Badge>
                  <Badge variant="secondary">{q.type}</Badge>
                  {q.isObjective ? (
                    q.isCorrect ? (
                      <Badge variant="success">
                        <CheckCircle2 className="mr-1 size-3" />
                        Correct
                      </Badge>
                    ) : (
                      <Badge variant="destructive">
                        <XCircle className="mr-1 size-3" />
                        Incorrect
                      </Badge>
                    )
                  ) : q.evaluation ? (
                    <Badge variant="outline">{q.evaluation.status}</Badge>
                  ) : null}
                </div>
                <span className="font-mono text-sm font-semibold">
                  {q.marksObtained} / {q.maxMarks}
                </span>
              </div>

              <p className="text-sm font-medium text-foreground">{q.prompt}</p>

              <div className="rounded-lg bg-secondary/40 p-3 text-xs">
                <span className="font-semibold text-foreground">
                  Student Response:{" "}
                </span>
                <span className="text-muted-foreground">
                  {q.studentResponse || "No answer submitted."}
                </span>
              </div>

              {q.correctAnswer ? (
                <p className="text-xs text-emerald-700 dark:text-emerald-400">
                  <span className="font-semibold">Correct Answer: </span>
                  {q.correctAnswer}
                </p>
              ) : null}

              {q.evaluation ? (
                <div className="space-y-2 rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs">
                  <div className="flex flex-wrap gap-3 font-mono">
                    <span>AI Suggested: {q.evaluation.aiScore ?? "—"}</span>
                    <span>
                      Teacher Approved: {q.evaluation.finalScore ?? "Pending"}
                    </span>
                    {q.evaluation.confidence !== null ? (
                      <span>
                        Confidence: {Math.round(q.evaluation.confidence * 100)}%
                      </span>
                    ) : null}
                  </div>
                  {q.evaluation.aiFeedback ? (
                    <p>
                      <span className="font-semibold">Feedback: </span>
                      {q.evaluation.aiFeedback}
                    </p>
                  ) : null}
                  {q.evaluation.teacherNotes ? (
                    <p>
                      <span className="font-semibold">Teacher Notes: </span>
                      {q.evaluation.teacherNotes}
                    </p>
                  ) : null}
                  {q.evaluation.amendments.length > 0 ? (
                    <div className="border-t border-border pt-2 space-y-1">
                      <p className="font-semibold text-amber-700 dark:text-amber-400">
                        Post-Publication Amendments
                      </p>
                      {q.evaluation.amendments.map((am) => (
                        <p key={am.id} className="font-mono text-[11px]">
                          {am.originalScore} → {am.correctedScore} by{" "}
                          {am.amendedBy.name} ({am.reason}) ·{" "}
                          {new Date(am.createdAt).toLocaleString()}
                        </p>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Proctoring Incidents */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className="size-4 text-amber-500" />
            Proctoring Signals ({data.proctoringEvents.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {data.proctoringEvents.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No proctoring incidents recorded for this attempt.
            </p>
          ) : (
            <div className="space-y-2">
              {data.proctoringEvents.map((evt) => (
                <div
                  key={evt.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="font-mono">
                      {evt.type}
                    </Badge>
                    <Badge
                      variant={
                        evt.severity === "HIGH" || evt.severity === "CRITICAL"
                          ? "destructive"
                          : "secondary"
                      }
                    >
                      {evt.severity}
                    </Badge>
                    {evt.durationMs ? (
                      <span className="font-mono text-muted-foreground">
                        {(evt.durationMs / 1000).toFixed(1)}s
                      </span>
                    ) : null}
                  </div>
                  <span className="font-mono text-muted-foreground">
                    {new Date(evt.serverReceivedAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
