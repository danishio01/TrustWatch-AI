"use client";

import * as React from "react";
import { Download, History, MessageSquareText } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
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

interface QuestionResultRow {
  questionId: string;
  order: number;
  type: string;
  prompt: string;
  maxMarks: number;
  submittedResponse: string;
  score: number | null;
  aiFeedback: string | null;
  evaluationStatus: string | null;
}

interface PerformanceAttempt {
  id: string;
  status: string;
  startedAt: string | null;
  submittedAt: string | null;
  evaluationStatus: "PUBLISHED" | "GRADED_PENDING_RELEASE" | "PENDING";
  totalScore: number | null;
  examination: {
    id: string;
    code: string;
    title: string;
    resultsPublished: boolean;
    totalMarks: number;
  };
  questionResults: QuestionResultRow[];
}

export default function StudentHistoryPage() {
  const [attempts, setAttempts] = React.useState<PerformanceAttempt[]>([]);
  const [selectedId, setSelectedId] = React.useState<string>("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);

  const load = () => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  };

  React.useEffect(() => {
    let active = true;
    fetch("/api/student/performance")
      .then(async (res) => {
        const data = (await res.json()) as {
          attempts?: PerformanceAttempt[];
          selectedAttempt?: PerformanceAttempt | null;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error ?? "Failed to load history.");
        if (active) {
          setError(null);
          const list = data.attempts ?? [];
          setAttempts(list);
          setSelectedId((prev) => prev || list[0]?.id || "");
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load history."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadTick]);

  const selected = attempts.find((a) => a.id === selectedId) ?? attempts[0] ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Examination History & Performance"
        description="View your examination attempts, published marks, question-wise scores, and AI evaluation feedback."
      />

      {loading ? (
        <TableSkeleton rows={3} />
      ) : error ? (
        <ErrorState description={error} onRetry={load} />
      ) : attempts.length === 0 ? (
        <EmptyState
          icon={History}
          title="No examination attempts yet"
          description="Completed and in-progress examination attempts will appear here."
        />
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Your Examination Attempts</CardTitle>
              <CardDescription>
                Select an attempt below to inspect question-wise results and feedback.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="pb-3 font-medium">Course</th>
                      <th className="pb-3 font-medium">Assessment</th>
                      <th className="pb-3 font-medium">Submitted</th>
                      <th className="pb-3 font-medium">Score</th>
                      <th className="pb-3 font-medium">Evaluation</th>
                      <th className="pb-3 font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {attempts.map((row) => {
                      const isSelected = row.id === selected?.id;
                      return (
                        <tr
                          key={row.id}
                          className={
                            isSelected ? "bg-primary/5" : "hover:bg-secondary/40"
                          }
                        >
                          <td className="py-3.5 font-mono text-xs font-semibold">
                            {row.examination.code}
                          </td>
                          <td className="py-3.5 font-medium text-foreground">
                            {row.examination.title}
                          </td>
                          <td className="py-3.5 text-muted-foreground">
                            {row.submittedAt
                              ? new Date(row.submittedAt).toLocaleString()
                              : row.status}
                          </td>
                          <td className="py-3.5 font-mono font-semibold">
                            {row.examination.resultsPublished &&
                              row.totalScore !== null
                              ? `${row.totalScore} / ${row.examination.totalMarks}`
                              : "Pending release"}
                          </td>
                          <td className="py-3.5">
                            <Badge
                              variant={
                                row.evaluationStatus === "PUBLISHED"
                                  ? "success"
                                  : "secondary"
                              }
                            >
                              {row.evaluationStatus === "PUBLISHED"
                                ? "Published"
                                : row.evaluationStatus === "GRADED_PENDING_RELEASE"
                                  ? "Graded (Unpublished)"
                                  : "Pending"}
                            </Badge>
                          </td>
                          <td className="py-3.5">
                            <Button
                              variant={isSelected ? "default" : "outline"}
                              size="sm"
                              onClick={() => setSelectedId(row.id)}
                            >
                              {isSelected ? "Viewing" : "Inspect"}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 md:hidden">
                {attempts.map((row) => (
                  <div
                    key={row.id}
                    className="rounded-lg border border-border p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="default" className="font-mono">
                        {row.examination.code}
                      </Badge>
                      <Badge
                        variant={
                          row.evaluationStatus === "PUBLISHED"
                            ? "success"
                            : "secondary"
                        }
                      >
                        {row.evaluationStatus === "PUBLISHED"
                          ? "Published"
                          : "Pending"}
                      </Badge>
                    </div>
                    <p className="text-sm font-medium text-foreground">
                      {row.examination.title}
                    </p>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        {row.submittedAt
                          ? new Date(row.submittedAt).toLocaleDateString()
                          : row.status}
                      </span>
                      <span className="font-mono font-semibold text-foreground">
                        {row.examination.resultsPublished &&
                          row.totalScore !== null
                          ? `${row.totalScore} / ${row.examination.totalMarks}`
                          : "Pending release"}
                      </span>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={() => setSelectedId(row.id)}
                    >
                      Inspect Results
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {selected ? (
            <Card className="min-w-0 overflow-hidden">
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-4 space-y-0">
                <div className="min-w-0 flex-1">
                  <CardTitle className="break-words">
                    {selected.examination.code} — {selected.examination.title}
                  </CardTitle>
                  <CardDescription>
                    Question-wise breakdown and AI evaluation feedback.
                  </CardDescription>
                </div>
                {selected.examination.resultsPublished ? (
                  <Button variant="outline" size="sm" asChild>
                    <a
                      href={`/api/student/performance/${selected.id}/export`}
                      download
                    >
                      <Download className="size-4" />
                      Export My Report (CSV)
                    </a>
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent>
                {!selected.examination.resultsPublished ? (
                  <div className="rounded-lg border border-border bg-secondary/40 p-6 text-center text-sm text-muted-foreground">
                    Results for this examination have not been published by your instructor yet.
                  </div>
                ) : selected.questionResults.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No question breakdown available.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {selected.questionResults.map((q) => (
                      <div
                        key={q.questionId}
                        className="min-w-0 rounded-lg border border-border p-3.5 space-y-2.5 sm:p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline" className="font-mono">
                              Q{q.order}
                            </Badge>
                            <Badge variant="secondary">{q.type}</Badge>
                          </div>
                          <span className="font-mono text-sm font-semibold text-foreground">
                            {q.score !== null ? q.score : "—"} / {q.maxMarks}
                          </span>
                        </div>
                        <p className="break-words text-sm font-medium text-foreground">
                          {q.prompt}
                        </p>
                        <div className="break-words rounded-md bg-secondary/50 p-3 text-xs text-muted-foreground">
                          <span className="font-semibold text-foreground">
                            Your Response:{" "}
                          </span>
                          {q.submittedResponse || "No answer submitted."}
                        </div>
                        {q.aiFeedback ? (
                          <div className="flex items-start gap-2 rounded-md border border-primary/20 bg-primary/5 p-3 text-xs text-foreground">
                            <MessageSquareText className="size-4 shrink-0 text-primary mt-0.5" />
                            <div>
                              <span className="font-semibold">
                                Evaluation Feedback:{" "}
                              </span>
                              {q.aiFeedback}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}
    </div>
  );
}
