"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Plus,
  RefreshCw,
  Send,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import {
  EmptyState,
  ErrorState,
  TableSkeleton,
} from "@/components/shared/state-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type LifecycleStage =
  | "DRAFT"
  | "SCHEDULED"
  | "LIVE"
  | "AWAITING_EVALUATION"
  | "EVALUATION_IN_PROGRESS"
  | "EVALUATION_COMPLETED"
  | "RESULTS_PUBLISHED";

interface TeacherExamSummary {
  id: string;
  code: string;
  title: string;
  description: string | null;
  status: string;
  durationMinutes: number;
  startsAt: string;
  endsAt: string;
  totalMarks: number;
  resultsPublished: boolean;
  evaluationJobStatus: string;
  lifecycleStage: LifecycleStage;
  activeAttemptCount: number;
  submittedCount: number;
  subjectiveQuestionCount: number;
  evaluatedStudentsCount: number;
  pendingStudentsCount: number;
  _count: {
    questions: number;
    attempts: number;
  };
}

function lifecycleBadge(stage: LifecycleStage) {
  switch (stage) {
    case "RESULTS_PUBLISHED":
      return <Badge variant="success">Results Published</Badge>;
    case "EVALUATION_COMPLETED":
      return <Badge variant="default">Evaluation Completed</Badge>;
    case "EVALUATION_IN_PROGRESS":
      return <Badge variant="warning">Evaluation In Progress</Badge>;
    case "AWAITING_EVALUATION":
      return <Badge variant="warning">Awaiting Evaluation</Badge>;
    case "LIVE":
      return <Badge variant="success">Live</Badge>;
    case "SCHEDULED":
      return <Badge variant="secondary">Scheduled</Badge>;
    default:
      return <Badge variant="outline">Draft</Badge>;
  }
}

export default function TeacherExamsPage() {
  const [exams, setExams] = React.useState<TeacherExamSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);

  const [completeTarget, setCompleteTarget] =
    React.useState<TeacherExamSummary | null>(null);
  const [earlyWarning, setEarlyWarning] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadExams = () => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  };

  React.useEffect(() => {
    let active = true;
    fetch("/api/teacher/exams")
      .then(async (res) => {
        const data = (await res.json()) as {
          exams?: TeacherExamSummary[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error ?? "Failed to load examinations.");
        }
        if (active) {
          setError(null);
          setExams(data.exams ?? []);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load examinations."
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

  const handleMarkExamCompleted = async (forceEarlyCompletion = false) => {
    if (!completeTarget) return;
    setBusyId(completeTarget.id);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/teacher/exams/${completeTarget.id}/complete-exam`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ forceEarlyCompletion }),
        }
      );
      const data = (await res.json()) as {
        error?: string;
        requiresEarlyTerminationConfirmation?: boolean;
      };
      if (
        res.status === 409 &&
        data.requiresEarlyTerminationConfirmation &&
        !forceEarlyCompletion
      ) {
        setEarlyWarning(data.error ?? "Students are currently taking this exam.");
        return;
      }
      if (!res.ok) {
        throw new Error(data.error ?? "Unable to mark exam completed.");
      }
      setCompleteTarget(null);
      setEarlyWarning(null);
      setNotice({
        type: "success",
        text: `${completeTarget.code} marked as completed. Evaluation is now available.`,
      });
      loadExams();
    } catch (err) {
      setCompleteTarget(null);
      setEarlyWarning(null);
      setNotice({
        type: "error",
        text:
          err instanceof Error ? err.message : "Unable to mark exam completed.",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Examination Management"
        description="Create assessments, manage live exams, evaluate submissions, inspect analytics, and publish verified results."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/teacher/analytics">
                <BarChart3 className="size-3.5" />
                Global Analytics
              </Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={loadExams}
              disabled={loading}
            >
              <RefreshCw className="size-3.5" />
              Refresh
            </Button>
            <Button asChild>
              <Link href="/teacher/exams/new">
                <Plus className="size-4" />
                Create Examination
              </Link>
            </Button>
          </div>
        }
      />

      {notice && (
        <div
          className={`rounded-xl border p-4 text-sm ${
            notice.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-destructive/30 bg-destructive/10 text-destructive"
          }`}
        >
          {notice.text}
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={3} />
      ) : error ? (
        <ErrorState description={error} onRetry={loadExams} />
      ) : exams.length === 0 ? (
        <EmptyState
          icon={BookOpenCheck}
          title="No examinations created yet"
          description="Create your first examination to add questions, configure rubrics, and publish it for students."
          action={
            <Button asChild>
              <Link href="/teacher/exams/new">
                <Plus className="size-4" />
                Create Examination
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4">
          {exams.map((exam) => {
            const canMarkCompleted =
              exam.status !== "DRAFT" &&
              exam.status !== "COMPLETED" &&
              exam.status !== "ARCHIVED";

            return (
              <Card key={exam.id}>
                <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="default" className="font-mono">
                        {exam.code}
                      </Badge>
                      {lifecycleBadge(exam.lifecycleStage)}
                      <span className="font-mono text-xs text-muted-foreground">
                        {exam.totalMarks} marks · {exam._count.questions}{" "}
                        questions
                      </span>
                    </div>
                    <h2 className="text-base font-semibold text-foreground">
                      {exam.title}
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Duration:{" "}
                      <span className="font-mono">
                        {exam.durationMinutes} mins
                      </span>{" "}
                      · Window: {new Date(exam.startsAt).toLocaleString()} —{" "}
                      {new Date(exam.endsAt).toLocaleString()} · Submitted:{" "}
                      <span className="font-mono">{exam.submittedCount}</span>
                      {exam.status === "COMPLETED" && (
                        <>
                          {" "}
                          · Evaluated:{" "}
                          <span className="font-mono">
                            {exam.evaluatedStudentsCount}/{exam.submittedCount}
                          </span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {canMarkCompleted && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEarlyWarning(null);
                          setCompleteTarget(exam);
                        }}
                      >
                        <CheckCircle2 className="mr-1.5 size-3.5" />
                        Mark Exam Completed
                      </Button>
                    )}

                    {exam.lifecycleStage === "AWAITING_EVALUATION" && (
                      <Button size="sm" asChild>
                        <Link href={`/evaluation/${exam.id}`}>
                          <ClipboardCheck className="mr-1.5 size-3.5" />
                          Evaluate Examination
                        </Link>
                      </Button>
                    )}

                    {exam.lifecycleStage === "EVALUATION_IN_PROGRESS" && (
                      <Button size="sm" asChild>
                        <Link href={`/evaluation/${exam.id}`}>
                          <ClipboardCheck className="mr-1.5 size-3.5" />
                          Continue Evaluation
                        </Link>
                      </Button>
                    )}

                    {exam.lifecycleStage === "EVALUATION_COMPLETED" && (
                      <Button size="sm" asChild>
                        <Link href={`/evaluation/${exam.id}`}>
                          <Send className="mr-1.5 size-3.5" />
                          Publish Results
                        </Link>
                      </Button>
                    )}

                    {exam.lifecycleStage === "RESULTS_PUBLISHED" && (
                      <Button size="sm" variant="secondary" asChild>
                        <Link href={`/evaluation/${exam.id}`}>
                          View Results / Evaluation
                        </Link>
                      </Button>
                    )}

                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/teacher/exams/${exam.id}?tab=analytics`}>
                        <BarChart3 className="mr-1.5 size-3.5" />
                        Analytics
                      </Link>
                    </Button>

                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/teacher/exams/${exam.id}`}>
                        Manage Examination
                        <ArrowRight className="ml-1.5 size-3.5" />
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog
        open={Boolean(completeTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setCompleteTarget(null);
            setEarlyWarning(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Mark {completeTarget?.code} as Completed?
            </DialogTitle>
            <DialogDescription>
              {earlyWarning ? (
                <span className="text-amber-600 dark:text-amber-400 font-medium">
                  {earlyWarning}
                </span>
              ) : (
                "Marking the examination as completed ends the exam-taking phase, stops accepting new student attempts, preserves all submitted answers, and makes evaluation available. Results will NOT be published automatically."
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setCompleteTarget(null);
                setEarlyWarning(null);
              }}
            >
              Cancel
            </Button>
            {earlyWarning ? (
              <Button
                variant="destructive"
                disabled={busyId === completeTarget?.id}
                onClick={() => handleMarkExamCompleted(true)}
              >
                {busyId === completeTarget?.id && (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                )}
                Confirm Early Completion
              </Button>
            ) : (
              <Button
                disabled={busyId === completeTarget?.id}
                onClick={() => handleMarkExamCompleted(false)}
              >
                {busyId === completeTarget?.id && (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                )}
                Confirm Mark Completed
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
