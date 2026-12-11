"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  FileSearch,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AiEvaluationOutput } from "@/lib/validations/evaluation";

interface ExamOption {
  id: string;
  code: string;
  title: string;
  status: string;
}

interface EvaluationItem {
  id: string;
  textResponse: string | null;
  attempt: {
    id: string;
    status: string;
    totalScore: number | null;
    student: {
      id: string;
      name: string;
      studentProfile: { usn: string } | null;
    };
  };
  question: {
    id: string;
    order: number;
    type: string;
    prompt: string;
    maxMarks: number;
  };
  evaluation: {
    id: string;
    aiScore: number | null;
    finalScore: number | null;
    confidence: number | null;
    needsHumanReview: boolean;
    aiFeedback: string | null;
    teacherNotes: string | null;
    status: "PENDING" | "AI_GRADED" | "REVIEWED" | "AMENDED";
    aiPayload: AiEvaluationOutput | Record<string, never>;
  } | null;
}

interface SimilarityReportRow {
  id: string;
  questionId: string;
  questionLabel: string;
  studentAName: string;
  studentBName: string;
  lexicalScore: number;
  semanticScore: number;
  combinedScore: number;
  matchingPassages: string[];
  flagged: boolean;
  thresholdUsed: number;
}

export function TeacherEvaluationDashboard() {
  const [exams, setExams] = React.useState<ExamOption[]>([]);
  const [selectedExamId, setSelectedExamId] = React.useState("");
  const [resultsPublished, setResultsPublished] = React.useState(false);
  const [publishMessage, setPublishMessage] = React.useState<string | null>(null);
  const [publishing, setPublishing] = React.useState(false);
  const [amendTarget, setAmendTarget] = React.useState<EvaluationItem | null>(null);
  const [amendScore, setAmendScore] = React.useState("");
  const [amendReason, setAmendReason] = React.useState("");
  const [jobStatus, setJobStatus] = React.useState("IDLE");
  const [threshold, setThreshold] = React.useState("0.65");
  const [progress, setProgress] = React.useState({
    totalSubjectiveAnswers: 0,
    pending: 0,
    aiGraded: 0,
    reviewed: 0,
    lowConfidence: 0,
  });
  const [items, setItems] = React.useState<EvaluationItem[]>([]);
  const [reports, setReports] = React.useState<SimilarityReportRow[]>([]);
  const [groups, setGroups] = React.useState<
    { groupId: string; members: string[] }[]
  >([]);

  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState<
    "ALL" | "LOW_CONFIDENCE" | "AI_GRADED" | "REVIEWED"
  >("ALL");
  const [scoreDrafts, setScoreDrafts] = React.useState<Record<string, string>>(
    {}
  );
  const [notesDrafts, setNotesDrafts] = React.useState<Record<string, string>>(
    {}
  );
  const [savingId, setSavingId] = React.useState<string | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);

  React.useEffect(() => {
    let active = true;
    fetch("/api/teacher/exams")
      .then((r) => r.json())
      .then((data: { exams?: ExamOption[] }) => {
        if (!active) return;
        const list = data.exams ?? [];
        setExams(list);
        if (list.length > 0) {
          const preferred =
            list.find((e) => e.status === "COMPLETED") ?? list[0];
          setSelectedExamId(preferred.id);
        } else {
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(() => {
    if (!selectedExamId) return;
    let active = true;
    fetch(`/api/teacher/exams/${selectedExamId}/evaluations`)
      .then(async (res) => {
        const data = (await res.json()) as {
          exam?: {
            evaluationJobStatus: string;
            similarityThreshold: number;
            resultsPublished?: boolean;
          };
          progress?: typeof progress;
          items?: EvaluationItem[];
          similarityReports?: SimilarityReportRow[];
          similarityGroups?: { groupId: string; members: string[] }[];
          error?: string;
        };
        if (!res.ok) throw new Error(data.error ?? "Failed to load evaluations.");
        if (!active) return;
        setError(null);
        setJobStatus(data.exam?.evaluationJobStatus ?? "IDLE");
        setResultsPublished(Boolean(data.exam?.resultsPublished));
        if (data.exam?.similarityThreshold) {
          setThreshold(String(data.exam.similarityThreshold));
        }
        if (data.progress) setProgress(data.progress);
        setItems(data.items ?? []);
        setReports(data.similarityReports ?? []);
        setGroups(data.similarityGroups ?? []);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load evaluations."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedExamId, reloadTick]);

  // Poll while QUEUED or PROCESSING
  React.useEffect(() => {
    if (jobStatus !== "QUEUED" && jobStatus !== "PROCESSING") return;
    const t = setInterval(() => setReloadTick((v) => v + 1), 2500);
    return () => clearInterval(t);
  }, [jobStatus]);

  const triggerEvaluation = async () => {
    if (!selectedExamId) return;
    setJobStatus("QUEUED");
    await fetch(`/api/teacher/exams/${selectedExamId}/evaluate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threshold: Number(threshold) || 0.65 }),
    });
    setReloadTick((v) => v + 1);
  };

  const triggerSimilarityRescan = async () => {
    if (!selectedExamId) return;
    setJobStatus("QUEUED");
    await fetch(`/api/teacher/exams/${selectedExamId}/similarity`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threshold: Number(threshold) || 0.65 }),
    });
    setReloadTick((v) => v + 1);
  };

  const handleApproveReview = async (
    item: EvaluationItem,
    score: number,
    action: "SAVE" | "APPROVE" | "REOPEN" = "APPROVE"
  ) => {
    if (!item.evaluation) return;
    setSavingId(item.evaluation.id);
    setPublishMessage(null);
    try {
      const res = await fetch(
        `/api/teacher/exams/${selectedExamId}/evaluations/${item.evaluation.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            finalScore: score,
            teacherNotes:
              notesDrafts[item.evaluation.id] ??
              item.evaluation.teacherNotes ??
              undefined,
            action,
          }),
        }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setPublishMessage(data.error ?? "Unable to save evaluation.");
      } else {
        setReloadTick((v) => v + 1);
      }
    } finally {
      setSavingId(null);
    }
  };

  const handlePublishResults = async () => {
    if (!selectedExamId) return;
    setPublishing(true);
    setPublishMessage(null);
    try {
      const res = await fetch(
        `/api/teacher/exams/${selectedExamId}/publish-results`,
        { method: "POST" }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setPublishMessage(data.error ?? "Unable to publish results.");
      } else {
        setPublishMessage("Results published to students.");
        setReloadTick((v) => v + 1);
      }
    } finally {
      setPublishing(false);
    }
  };

  const handleAmendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amendTarget?.evaluation) return;
    setSavingId(amendTarget.evaluation.id);
    setPublishMessage(null);
    try {
      const res = await fetch(
        `/api/teacher/exams/${selectedExamId}/evaluations/${amendTarget.evaluation.id}/amend`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            correctedScore: Number(amendScore),
            reason: amendReason,
          }),
        }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setPublishMessage(data.error ?? "Amendment failed.");
      } else {
        setAmendTarget(null);
        setAmendReason("");
        setPublishMessage("Published mark amended and logged to audit trail.");
        setReloadTick((v) => v + 1);
      }
    } finally {
      setSavingId(null);
    }
  };

  const filteredItems = items.filter((item) => {
    if (filter === "LOW_CONFIDENCE") return Boolean(item.evaluation?.needsHumanReview);
    if (filter === "AI_GRADED") return item.evaluation?.status === "AI_GRADED";
    if (filter === "REVIEWED") return item.evaluation?.status === "REVIEWED";
    return true;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Evaluation & Similarity Investigation"
        description="Review Gemini rubric-based scores, override marks, and inspect cross-submission similarity signals."
        badge={`Job: ${jobStatus}`}
        actions={
          <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-2 sm:w-auto">
            {exams.length > 0 ? (
              <select
                aria-label="Select examination"
                value={selectedExamId}
                onChange={(e) => {
                  if (e.target.value === selectedExamId) return;
                  setLoading(true);
                  setSelectedExamId(e.target.value);
                }}
                className="h-9 w-full max-w-full truncate rounded-lg border border-input bg-card px-3 text-sm sm:w-auto sm:max-w-xs"
              >
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.code}: {ex.title}
                  </option>
                ))}
              </select>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setReloadTick((v) => v + 1)}
            >
              <RefreshCw className="size-3.5" />
              Refresh
            </Button>
            <Button
              size="sm"
              disabled={
                !selectedExamId ||
                jobStatus === "QUEUED" ||
                jobStatus === "PROCESSING"
              }
              onClick={triggerEvaluation}
            >
              {jobStatus === "QUEUED" || jobStatus === "PROCESSING" ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Evaluating...
                </>
              ) : (
                <>
                  <Sparkles className="size-3.5" />
                  Run AI Evaluation
                </>
              )}
            </Button>
            {!resultsPublished ? (
              <Button
                size="sm"
                variant="outline"
                disabled={!selectedExamId || publishing}
                onClick={handlePublishResults}
              >
                {publishing ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="size-3.5" />
                )}
                Publish Results
              </Button>
            ) : (
              <Badge variant="success" className="h-8 px-3">
                Results Published
              </Badge>
            )}
          </div>
        }
      />

      {publishMessage ? (
        <div className="rounded-lg border border-border bg-card px-4 py-2.5 text-xs font-medium text-foreground">
          {publishMessage}
        </div>
      ) : null}

      {loading ? (
        <TableSkeleton rows={4} />
      ) : error ? (
        <ErrorState
          description={error}
          onRetry={() => setReloadTick((v) => v + 1)}
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Subjective Answers"
              value={String(progress.totalSubjectiveAnswers)}
              subtitle={`${progress.pending} pending evaluation`}
              icon={Bot}
            />
            <StatCard
              title="AI Suggested"
              value={String(progress.aiGraded)}
              subtitle="Awaiting teacher approval"
              icon={Sparkles}
            />
            <StatCard
              title="Teacher Reviewed"
              value={String(progress.reviewed)}
              subtitle="Finalized & approved"
              icon={CheckCircle2}
              tone="success"
            />
            <StatCard
              title="Low Confidence"
              value={String(progress.lowConfidence)}
              subtitle="Flagged for manual review"
              icon={ShieldAlert}
              tone={progress.lowConfidence > 0 ? "warning" : "success"}
            />
          </div>

          <Tabs defaultValue="evaluation">
            <TabsList>
              <TabsTrigger value="evaluation">
                Descriptive Evaluation ({items.length})
              </TabsTrigger>
              <TabsTrigger value="similarity">
                Similarity Signals ({reports.filter((r) => r.flagged).length} flagged)
              </TabsTrigger>
            </TabsList>

            <TabsContent value="evaluation" className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: "ALL", label: "All" },
                    { key: "LOW_CONFIDENCE", label: "Low Confidence" },
                    { key: "AI_GRADED", label: "Awaiting Approval" },
                    { key: "REVIEWED", label: "Reviewed" },
                  ] as const
                ).map((f) => (
                  <Button
                    key={f.key}
                    size="sm"
                    variant={filter === f.key ? "default" : "outline"}
                    onClick={() => setFilter(f.key)}
                  >
                    {f.label}
                  </Button>
                ))}
              </div>

              {filteredItems.length === 0 ? (
                <EmptyState
                  icon={Bot}
                  title="No subjective answers to display"
                  description="Once students submit short-answer or descriptive responses, run AI evaluation to generate rubric suggestions."
                />
              ) : (
                <div className="space-y-4">
                  {filteredItems.map((item) => {
                    const ev = item.evaluation;
                    const payload =
                      ev && "criteriaAssessment" in ev.aiPayload
                        ? (ev.aiPayload as AiEvaluationOutput)
                        : null;
                    const draftScore =
                      ev && scoreDrafts[ev.id] !== undefined
                        ? scoreDrafts[ev.id]
                        : String(ev?.finalScore ?? ev?.aiScore ?? 0);

                    return (
                      <Card key={item.id}>
                        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-foreground">
                                {item.attempt.student.name}
                              </span>
                              <Link
                                href={`/teacher/students/${item.attempt.id}`}
                                className="text-xs font-medium text-primary hover:underline"
                              >
                                Inspect Student
                              </Link>
                              <Badge variant="outline" className="font-mono">
                                Q{item.question.order} · {item.question.maxMarks}m
                              </Badge>
                              {ev ? (
                                <Badge
                                  variant={
                                    ev.status === "REVIEWED"
                                      ? "success"
                                      : ev.needsHumanReview
                                        ? "warning"
                                        : "secondary"
                                  }
                                >
                                  {ev.status}
                                  {ev.needsHumanReview ? " · Low Confidence" : ""}
                                </Badge>
                              ) : (
                                <Badge variant="secondary">Not Evaluated</Badge>
                              )}
                            </div>
                            <CardDescription>
                              {item.question.prompt}
                            </CardDescription>
                          </div>

                          {ev?.confidence !== null &&
                          ev?.confidence !== undefined ? (
                            <span className="font-mono text-xs text-muted-foreground">
                              Confidence: {(ev.confidence * 100).toFixed(0)}%
                            </span>
                          ) : null}
                        </CardHeader>

                        <CardContent className="space-y-4">
                          <div className="rounded-lg border border-border bg-secondary/30 p-3.5 text-sm">
                            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Student Response
                            </p>
                            <p className="whitespace-pre-line text-foreground">
                              {item.textResponse || "(Blank response)"}
                            </p>
                          </div>

                          {payload ? (
                            <div className="grid gap-3 rounded-lg border border-border p-3.5 text-xs sm:grid-cols-2">
                              <div className="space-y-2">
                                <p className="font-semibold text-foreground">
                                  AI Suggested: {ev?.aiScore} /{" "}
                                  {item.question.maxMarks}
                                </p>
                                <p className="text-muted-foreground">
                                  {payload.explanation}
                                </p>
                                {payload.missingConcepts.length > 0 ? (
                                  <p className="text-amber-700 dark:text-amber-300">
                                    <strong>Missing:</strong>{" "}
                                    {payload.missingConcepts.join(", ")}
                                  </p>
                                ) : null}
                              </div>
                              <div className="space-y-1.5">
                                <p className="font-semibold text-foreground">
                                  Criteria Breakdown
                                </p>
                                {payload.criteriaAssessment.map((c, i) => (
                                  <div
                                    key={i}
                                    className="flex items-start justify-between gap-2 border-b border-border/60 pb-1"
                                  >
                                    <span className="text-muted-foreground">
                                      {c.criterionName}
                                    </span>
                                    <span className="font-mono font-semibold shrink-0">
                                      {c.awardedMarks}/{c.maxMarks}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ) : null}

                          {ev ? (
                            <div className="flex flex-wrap items-end gap-3 border-t border-border pt-3">
                              <div className="space-y-1">
                                <Label
                                  htmlFor={`score-${ev.id}`}
                                  className="text-xs"
                                >
                                  Final Marks (0–{item.question.maxMarks})
                                </Label>
                                <Input
                                  id={`score-${ev.id}`}
                                  type="number"
                                  min={0}
                                  max={item.question.maxMarks}
                                  step="0.5"
                                  className="h-9 w-28 font-mono"
                                  value={draftScore}
                                  onChange={(e) =>
                                    setScoreDrafts((p) => ({
                                      ...p,
                                      [ev.id]: e.target.value,
                                    }))
                                  }
                                />
                              </div>
                              <div className="min-w-48 flex-1 space-y-1">
                                <Label
                                  htmlFor={`note-${ev.id}`}
                                  className="text-xs"
                                >
                                  Teacher Feedback (Optional)
                                </Label>
                                <Input
                                  id={`note-${ev.id}`}
                                  className="h-9"
                                  placeholder="Add faculty feedback or override note..."
                                  value={
                                    notesDrafts[ev.id] ?? ev.teacherNotes ?? ""
                                  }
                                  onChange={(e) =>
                                    setNotesDrafts((p) => ({
                                      ...p,
                                      [ev.id]: e.target.value,
                                    }))
                                  }
                                />
                              </div>
                              {!resultsPublished ? (
                                <div className="flex flex-wrap gap-2">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={savingId === ev.id}
                                    onClick={() =>
                                      handleApproveReview(
                                        item,
                                        Number(draftScore) || 0,
                                        "SAVE"
                                      )
                                    }
                                  >
                                    Save Draft
                                  </Button>
                                  <Button
                                    size="sm"
                                    disabled={savingId === ev.id}
                                    onClick={() =>
                                      handleApproveReview(
                                        item,
                                        Number(draftScore) || 0,
                                        "APPROVE"
                                      )
                                    }
                                  >
                                    <CheckCircle2 className="size-3.5" />
                                    {ev.status === "REVIEWED"
                                      ? "Update Approved"
                                      : "Accept & Approve"}
                                  </Button>
                                  {ev.status === "REVIEWED" ? (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      disabled={savingId === ev.id}
                                      onClick={() =>
                                        handleApproveReview(
                                          item,
                                          Number(draftScore) || 0,
                                          "REOPEN"
                                        )
                                      }
                                    >
                                      Reopen
                                    </Button>
                                  ) : null}
                                </div>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setAmendTarget(item);
                                    setAmendScore(
                                      String(ev.finalScore ?? ev.aiScore ?? 0)
                                    );
                                    setAmendReason("");
                                  }}
                                >
                                  Amend Published Mark
                                </Button>
                              )}
                            </div>
                          ) : null}

                          {amendTarget?.evaluation?.id === ev?.id ? (
                            <form
                              onSubmit={handleAmendSubmit}
                              className="space-y-3 rounded-lg border border-amber-300 bg-amber-50/60 p-3.5 dark:border-amber-900 dark:bg-amber-950/30"
                            >
                              <p className="text-xs font-semibold text-foreground">
                                Audited Post-Publication Amendment
                              </p>
                              <div className="grid gap-3 sm:grid-cols-3">
                                <div className="space-y-1">
                                  <Label className="text-xs">
                                    Corrected Score (0–{item.question.maxMarks})
                                  </Label>
                                  <Input
                                    type="number"
                                    min={0}
                                    max={item.question.maxMarks}
                                    step="0.5"
                                    value={amendScore}
                                    onChange={(e) =>
                                      setAmendScore(e.target.value)
                                    }
                                    required
                                  />
                                </div>
                                <div className="space-y-1 sm:col-span-2">
                                  <Label className="text-xs">
                                    Reason for Amendment (Audited)
                                  </Label>
                                  <Input
                                    value={amendReason}
                                    onChange={(e) =>
                                      setAmendReason(e.target.value)
                                    }
                                    placeholder="e.g. Partial credit granted for alternative valid derivation"
                                    required
                                  />
                                </div>
                              </div>
                              <div className="flex gap-2">
                                <Button type="submit" size="sm">
                                  Confirm Amendment
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setAmendTarget(null)}
                                >
                                  Cancel
                                </Button>
                              </div>
                            </form>
                          ) : null}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </TabsContent>

            <TabsContent value="similarity" className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-border bg-card p-4">
                <div className="flex items-start gap-2.5 text-xs text-muted-foreground max-w-xl">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                  <span>
                    Similarity scores combine lexical overlap and semantic
                    embeddings as an <strong>investigation signal only</strong>,
                    never proof of plagiarism.
                  </span>
                </div>
                <div className="flex items-end gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="sim-thresh" className="text-xs">
                      Threshold (0.30–0.98)
                    </Label>
                    <Input
                      id="sim-thresh"
                      type="number"
                      min={0.3}
                      max={0.98}
                      step="0.05"
                      className="h-9 w-24 font-mono"
                      value={threshold}
                      onChange={(e) => setThreshold(e.target.value)}
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={triggerSimilarityRescan}
                  >
                    <FileSearch className="size-3.5" />
                    Re-scan
                  </Button>
                </div>
              </div>

              {groups.length > 0 ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm">
                      Potentially Similar Answer Groups
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-wrap gap-2">
                    {groups.map((g) => (
                      <Badge key={g.groupId} variant="warning">
                        {g.groupId}: {g.members.join(" ↔ ")}
                      </Badge>
                    ))}
                  </CardContent>
                </Card>
              ) : null}

              {reports.length === 0 ? (
                <EmptyState
                  icon={FileSearch}
                  title="No similarity comparisons yet"
                  description="Run AI evaluation or click Re-scan with at least two submitted subjective answers."
                />
              ) : (
                <div className="space-y-3">
                  {reports.map((rep) => (
                    <Card key={rep.id}>
                      <CardContent className="space-y-2 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-foreground">
                            {rep.studentAName} ↔ {rep.studentBName}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs text-muted-foreground">
                              Lexical {(rep.lexicalScore * 100).toFixed(0)}% ·
                              Semantic {(rep.semanticScore * 100).toFixed(0)}%
                            </span>
                            <Badge
                              variant={rep.flagged ? "warning" : "secondary"}
                            >
                              Combined {(rep.combinedScore * 100).toFixed(0)}%
                            </Badge>
                          </div>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {rep.questionLabel}
                        </p>
                        {rep.matchingPassages.length > 0 ? (
                          <div className="rounded-md border border-border bg-secondary/30 p-2 text-xs font-mono">
                            Matching phrases:{" "}
                            {rep.matchingPassages.join(" | ")}
                          </div>
                        ) : null}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
