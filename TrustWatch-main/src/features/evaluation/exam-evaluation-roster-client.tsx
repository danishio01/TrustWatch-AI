"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Search,
  Send,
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
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface StudentRosterRow {
  studentId: string;
  attemptId: string;
  name: string;
  email: string;
  usn: string | null;
  attemptStatus: string;
  submittedAt: string | null;
  objectiveScore: number;
  objectiveMaxMarks: number;
  descriptiveScore: number;
  descriptiveMaxMarks: number;
  totalScore: number;
  maxMarks: number;
  descriptiveCount: number;
  reviewedDescriptiveCount: number;
  aiSuggestedCount: number;
  evaluationStatus: "PENDING" | "IN_PROGRESS" | "COMPLETED";
}

interface ExamRosterPayload {
  exam: {
    id: string;
    title: string;
    subject: string;
    status: string;
    totalMarks: number;
    resultsPublished: boolean;
    evaluationJobStatus: string;
    objectiveQuestionCount: number;
    subjectiveQuestionCount: number;
  };
  summary: {
    submittedCount: number;
    evaluatedCount: number;
    pendingCount: number;
    allStudentsEvaluated: boolean;
  };
  students: StudentRosterRow[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
}

function evalStatusBadge(status: StudentRosterRow["evaluationStatus"]) {
  if (status === "COMPLETED") {
    return <Badge variant="success">Completed</Badge>;
  }
  if (status === "IN_PROGRESS") {
    return <Badge variant="warning">In Progress</Badge>;
  }
  return <Badge variant="secondary">Pending</Badge>;
}

export function ExamEvaluationRosterClient({ examId }: { examId: string }) {
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  const [page, setPage] = React.useState(1);
  const [data, setData] = React.useState<ExamRosterPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);
  const [actionBusy, setActionBusy] = React.useState<string | null>(null);
  const [actionNotice, setActionNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [publishOpen, setPublishOpen] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      search,
      status: statusFilter,
      page: String(page),
      pageSize: "20",
    });
    fetch(`/api/evaluation/${examId}?${params.toString()}`)
      .then(async (res) => {
        const body = (await res.json()) as ExamRosterPayload & {
          error?: string;
        };
        if (!res.ok) throw new Error(body.error ?? "Failed to load roster.");
        return body;
      })
      .then((payload) => {
        if (!active) return;
        setData(payload);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load roster.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [examId, search, statusFilter, page, reloadTick]);

  const handleCompleteEvaluation = async () => {
    setActionBusy("complete");
    setActionNotice(null);
    try {
      const res = await fetch(`/api/teacher/exams/${examId}/complete-evaluation`, {
        method: "POST",
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? "Unable to complete evaluation.");
      }
      setActionNotice({
        type: "success",
        text: "Evaluation marked as completed. You may now publish results when ready.",
      });
      setReloadTick((t) => t + 1);
    } catch (err) {
      setActionNotice({
        type: "error",
        text:
          err instanceof Error ? err.message : "Unable to complete evaluation.",
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handlePublishResults = async () => {
    setActionBusy("publish");
    setActionNotice(null);
    try {
      const res = await fetch(`/api/teacher/exams/${examId}/publish-results`, {
        method: "POST",
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? "Unable to publish results.");
      }
      setPublishOpen(false);
      setActionNotice({
        type: "success",
        text: "Results published! Students can now view their verified scores and feedback.",
      });
      setReloadTick((t) => t + 1);
    } catch (err) {
      setPublishOpen(false);
      setActionNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Unable to publish results.",
      });
    } finally {
      setActionBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Link
          href="/evaluation"
          className="inline-flex items-center gap-1 hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Back to Evaluation Examinations
        </Link>
      </div>

      <PageHeader
        title={data?.exam.title ?? "Exam Evaluation Roster"}
        description={
          data
            ? `${data.exam.subject} • Total Marks: ${data.exam.totalMarks} • Manual teacher verification required for descriptive answers.`
            : "Loading examination evaluation roster..."
        }
        badge={
          data?.exam.resultsPublished
            ? "Results Published"
            : data?.exam.evaluationJobStatus === "COMPLETED"
              ? "Evaluation Completed"
              : "Evaluation Open"
        }
        actions={
          data ? (
            <div className="flex flex-wrap items-center gap-2">
              {!data.exam.resultsPublished &&
                data.exam.evaluationJobStatus !== "COMPLETED" && (
                  <Button
                    variant="outline"
                    disabled={
                      !data.summary.allStudentsEvaluated || actionBusy !== null
                    }
                    onClick={handleCompleteEvaluation}
                  >
                    {actionBusy === "complete" ? (
                      <Loader2 className="mr-2 size-4 animate-spin" />
                    ) : (
                      <ClipboardCheck className="mr-2 size-4" />
                    )}
                    Complete Evaluation
                  </Button>
                )}
              {!data.exam.resultsPublished && (
                <Button
                  disabled={
                    !data.summary.allStudentsEvaluated || actionBusy !== null
                  }
                  onClick={() => setPublishOpen(true)}
                >
                  <Send className="mr-2 size-4" />
                  Publish Result
                </Button>
              )}
            </div>
          ) : undefined
        }
      />

      {actionNotice && (
        <div
          className={`rounded-xl border p-4 text-sm ${
            actionNotice.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-destructive/30 bg-destructive/10 text-destructive"
          }`}
        >
          {actionNotice.text}
        </div>
      )}

      {data && (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard
            title="Submitted Students"
            value={String(data.summary.submittedCount)}
            subtitle="Ready for review"
            icon={Users}
          />
          <StatCard
            title="Evaluated Students"
            value={String(data.summary.evaluatedCount)}
            subtitle="All descriptive graded"
            icon={CheckCircle2}
          />
          <StatCard
            title="Pending Students"
            value={String(data.summary.pendingCount)}
            subtitle="Awaiting teacher marks"
            icon={ClipboardCheck}
          />
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => {
              setLoading(true);
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search by student name, USN, or email..."
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(["ALL", "PENDING", "IN_PROGRESS", "COMPLETED"] as const).map(
            (st) => (
              <Button
                key={st}
                size="sm"
                variant={statusFilter === st ? "default" : "outline"}
                onClick={() => {
                  setLoading(true);
                  setPage(1);
                  setStatusFilter(st);
                }}
              >
                {st === "ALL"
                  ? "All"
                  : st === "IN_PROGRESS"
                    ? "In Progress"
                    : st === "COMPLETED"
                      ? "Completed"
                      : "Pending"}
              </Button>
            )
          )}
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={6} />
      ) : error ? (
        <ErrorState
          title="Unable to load student roster"
          description={error}
          onRetry={() => {
            setLoading(true);
            setReloadTick((t) => t + 1);
          }}
        />
      ) : !data || data.students.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No matching student submissions"
          description="No submitted attempts match the current search or status filter."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Student</th>
                    <th className="px-4 py-3 font-medium">Submitted</th>
                    <th className="px-4 py-3 font-medium">Objective</th>
                    <th className="px-4 py-3 font-medium">Descriptive</th>
                    <th className="px-4 py-3 font-medium">Total</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {data.students.map((st) => (
                    <tr key={st.studentId} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">
                          {st.name}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {st.usn ? `${st.usn} • ` : ""}
                          {st.email}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {st.submittedAt
                          ? new Date(st.submittedAt).toLocaleString()
                          : "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {st.objectiveScore} / {st.objectiveMaxMarks}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {st.descriptiveScore} / {st.descriptiveMaxMarks}
                        <span className="ml-1.5 text-muted-foreground">
                          ({st.reviewedDescriptiveCount}/{st.descriptiveCount})
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold">
                        {st.totalScore} / {st.maxMarks}
                      </td>
                      <td className="px-4 py-3">
                        {evalStatusBadge(st.evaluationStatus)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/evaluation/${examId}/${st.studentId}`}>
                            Evaluate Student
                            <ArrowRight className="ml-1.5 size-3.5" />
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.pagination.totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
                <span>
                  Page {data.pagination.page} of {data.pagination.totalPages} (
                  {data.pagination.totalItems} students)
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => {
                      setLoading(true);
                      setPage((p) => p - 1);
                    }}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page >= data.pagination.totalPages}
                    onClick={() => {
                      setLoading(true);
                      setPage((p) => p + 1);
                    }}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publish Examination Results?</DialogTitle>
            <DialogDescription>
              Publishing results makes final scores and teacher feedback visible
              to all students. Post-publication mark changes will require an
              audited amendment with a recorded reason.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPublishOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={actionBusy === "publish"}
              onClick={handlePublishResults}
            >
              {actionBusy === "publish" && (
                <Loader2 className="mr-2 size-4 animate-spin" />
              )}
              Confirm & Publish Results
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
