"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck2,
  Send,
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface EvaluationExamRow {
  id: string;
  title: string;
  subject: string;
  status: string;
  startsAt: string;
  endsAt: string;
  totalMarks: number;
  resultsPublished: boolean;
  evaluationJobStatus: string;
  subjectiveQuestionCount: number;
  submittedAttemptsCount: number;
  evaluatedStudentsCount: number;
  pendingStudentsCount: number;
  progressPercent: number;
  evaluationState:
    | "PENDING_EVALUATION"
    | "IN_PROGRESS"
    | "COMPLETED"
    | "PUBLISHED";
}

interface EvaluationLandingPayload {
  exams: EvaluationExamRow[];
  summary: {
    totalExams: number;
    pendingCount: number;
    inProgressCount: number;
    completedCount: number;
    publishedCount: number;
  };
}

const FILTERS = [
  { key: "ALL", label: "All Exams" },
  { key: "PENDING_EVALUATION", label: "Pending" },
  { key: "IN_PROGRESS", label: "In Progress" },
  { key: "COMPLETED", label: "Completed" },
  { key: "PUBLISHED", label: "Published" },
] as const;

function stateBadge(state: EvaluationExamRow["evaluationState"]) {
  switch (state) {
    case "PUBLISHED":
      return <Badge variant="success">Results Published</Badge>;
    case "COMPLETED":
      return <Badge variant="default">Evaluation Completed</Badge>;
    case "IN_PROGRESS":
      return <Badge variant="warning">In Progress</Badge>;
    default:
      return <Badge variant="secondary">Pending Evaluation</Badge>;
  }
}

export function EvaluationLandingClient() {
  const [filter, setFilter] = React.useState<string>("ALL");
  const [data, setData] = React.useState<EvaluationLandingPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);

  React.useEffect(() => {
    let active = true;
    fetch(`/api/evaluation?filter=${encodeURIComponent(filter)}`)
      .then(async (res) => {
        const body = (await res.json()) as EvaluationLandingPayload & {
          error?: string;
        };
        if (!res.ok) throw new Error(body.error ?? "Failed to load evaluations.");
        return body;
      })
      .then((payload) => {
        if (!active) return;
        setData(payload);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load evaluations."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [filter, reloadTick]);

  const handleFilterChange = (next: string) => {
    setLoading(true);
    setFilter(next);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Examination Evaluation"
        description="Manual-first faculty grading workspace with optional AI rubric suggestions and explicit result publication."
        badge="Faculty Evaluation"
      />

      {data && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Active Examinations"
            value={String(data.summary.totalExams)}
            subtitle="Non-draft exams"
            icon={FileCheck2}
          />
          <StatCard
            title="Pending / In Progress"
            value={String(
              data.summary.pendingCount + data.summary.inProgressCount
            )}
            subtitle="Awaiting manual grading"
            icon={Clock}
          />
          <StatCard
            title="Completed"
            value={String(data.summary.completedCount)}
            subtitle="Ready to publish"
            icon={ClipboardCheck}
          />
          <StatCard
            title="Published"
            value={String(data.summary.publishedCount)}
            subtitle="Visible to students"
            icon={Send}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <Button
            key={f.key}
            size="sm"
            variant={filter === f.key ? "default" : "outline"}
            onClick={() => handleFilterChange(f.key)}
          >
            {f.label}
          </Button>
        ))}
      </div>

      {loading ? (
        <TableSkeleton rows={5} />
      ) : error ? (
        <ErrorState
          title="Unable to load examinations"
          description={error}
          onRetry={() => {
            setLoading(true);
            setReloadTick((t) => t + 1);
          }}
        />
      ) : !data || data.exams.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="No examinations in this view"
          description="Published or completed examinations with student submissions will appear here for evaluation."
        />
      ) : (
        <div className="grid gap-4">
          {data.exams.map((exam) => (
            <Card key={exam.id} className="transition-colors hover:border-primary/40">
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-lg">{exam.title}</CardTitle>
                    {stateBadge(exam.evaluationState)}
                    <Badge variant="outline">{exam.subject}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Exam status: {exam.status} &bull; Total Marks: {exam.totalMarks} &bull;{" "}
                    Subjective Questions: {exam.subjectiveQuestionCount}
                  </p>
                </div>
                <Button asChild className="shrink-0">
                  <Link href={`/evaluation/${exam.id}`}>
                    Open Evaluation
                    <ArrowRight className="ml-2 size-4" />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-3 text-sm sm:grid-cols-3">
                  <div className="rounded-lg border border-border/60 bg-muted/30 p-3">
                    <div className="text-xs text-muted-foreground">
                      Submitted Attempts
                    </div>
                    <div className="mt-1 text-lg font-semibold">
                      {exam.submittedAttemptsCount}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/60 bg-muted/30 p-3">
                    <div className="text-xs text-muted-foreground">
                      Evaluated Students
                    </div>
                    <div className="mt-1 text-lg font-semibold text-emerald-600 dark:text-emerald-400">
                      {exam.evaluatedStudentsCount}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/60 bg-muted/30 p-3">
                    <div className="text-xs text-muted-foreground">
                      Pending Students
                    </div>
                    <div className="mt-1 text-lg font-semibold text-amber-600 dark:text-amber-400">
                      {exam.pendingStudentsCount}
                    </div>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Evaluation Progress</span>
                    <span className="font-medium text-foreground">
                      {exam.progressPercent}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${exam.progressPercent}%` }}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
