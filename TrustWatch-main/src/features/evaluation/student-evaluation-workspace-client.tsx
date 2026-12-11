"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  History,
  Loader2,
  Save,
  Send,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { ErrorState, TableSkeleton } from "@/components/shared/state-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface AiPayloadShape {
  suggestedMarks?: number;
  explanation?: string;
  strengths?: string[];
  weaknesses?: string[];
  missingConcepts?: string[];
  confidence?: number;
}

interface AmendmentRow {
  id: string;
  previousScore: number | null;
  correctedScore: number;
  reason: string;
  createdAt: string;
  amendedBy?: { id: string; name: string } | null;
}

interface WorkspaceQuestion {
  questionId: string;
  order: number;
  type: string;
  isSubjective: boolean;
  prompt: string;
  maxMarks: number;
  explanation: string | null;
  options: Array<{
    id: string;
    label: string;
    text: string;
    isCorrect: boolean;
  }>;
  rubric: {
    criteria: unknown;
    sampleAnswer: string | null;
  } | null;
  answer: {
    id: string;
    selectedOptionId: string | null;
    selectedOptionIds: string[];
    textResponse: string | null;
    autoScore: number | null;
  } | null;
  evaluation: {
    id: string;
    status: "PENDING" | "AI_GRADED" | "REVIEWED" | "AMENDED";
    aiScore: number | null;
    finalScore: number | null;
    confidence: number | null;
    needsHumanReview: boolean;
    aiFeedback: string | null;
    teacherNotes: string | null;
    aiPayload: AiPayloadShape | null;
    approvedAt: string | null;
    amendments: AmendmentRow[];
  } | null;
}

interface WorkspacePayload {
  exam: {
    id: string;
    title: string;
    subject: string;
    totalMarks: number;
    resultsPublished: boolean;
    evaluationJobStatus: string;
  };
  student: {
    id: string;
    name: string;
    email: string;
    usn: string | null;
  };
  attempt: {
    id: string;
    status: string;
    submittedAt: string | null;
    totalScore: number;
    objectiveScore: number;
    objectiveMaxMarks: number;
    descriptiveScore: number;
    descriptiveMaxMarks: number;
    descriptiveCount: number;
    reviewedDescriptiveCount: number;
    evaluationStatus: "PENDING" | "IN_PROGRESS" | "COMPLETED";
  };
  questions: WorkspaceQuestion[];
}

export function StudentEvaluationWorkspaceClient({
  examId,
  studentId,
}: {
  examId: string;
  studentId: string;
}) {
  const [data, setData] = React.useState<WorkspacePayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);

  // Draft scores & notes keyed by questionId
  const [drafts, setDrafts] = React.useState<
    Record<string, { score: string; notes: string }>
  >({});

  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [publishOpen, setPublishOpen] = React.useState(false);

  // Amendment modal state
  const [amendTarget, setAmendTarget] = React.useState<{
    evaluationId: string;
    questionOrder: number;
    maxMarks: number;
    currentScore: number;
  } | null>(null);
  const [amendScore, setAmendScore] = React.useState("");
  const [amendReason, setAmendReason] = React.useState("");
  const [amendNotes, setAmendNotes] = React.useState("");

  React.useEffect(() => {
    let active = true;
    fetch(`/api/evaluation/${examId}/${studentId}`)
      .then(async (res) => {
        const body = (await res.json()) as WorkspacePayload & {
          error?: string;
        };
        if (!res.ok) {
          throw new Error(body.error ?? "Failed to load student evaluation.");
        }
        return body;
      })
      .then((payload) => {
        if (!active) return;
        setData(payload);
        setDrafts((prev) => {
          const next: Record<string, { score: string; notes: string }> = {};
          for (const q of payload.questions) {
            if (!q.isSubjective) continue;
            const savedScore = q.evaluation?.finalScore;
            next[q.questionId] = {
              score:
                savedScore !== null && savedScore !== undefined
                  ? String(savedScore)
                  : prev[q.questionId]?.score ?? "",
              notes:
                q.evaluation?.teacherNotes ?? prev[q.questionId]?.notes ?? "",
            };
          }
          return next;
        });
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load student evaluation."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [examId, studentId, reloadTick]);

  const saveEvaluations = async (
    items: Array<{ questionId: string; finalScore: number; teacherNotes: string }>,
    key: string
  ) => {
    setBusyKey(key);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/teacher/exams/${examId}/students/${studentId}/evaluate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ evaluations: items }),
        }
      );
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? "Failed to save evaluation.");
      }
      setNotice({
        type: "success",
        text:
          items.length === 1
            ? "Answer evaluation saved."
            : `Saved ${items.length} answer evaluations.`,
      });
      setReloadTick((t) => t + 1);
    } catch (err) {
      setNotice({
        type: "error",
        text:
          err instanceof Error ? err.message : "Failed to save evaluation.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveSingle = async (q: WorkspaceQuestion) => {
    const draft = drafts[q.questionId];
    const parsedScore = Number(draft?.score);
    if (!draft || draft.score.trim() === "" || Number.isNaN(parsedScore)) {
      setNotice({
        type: "error",
        text: `Enter valid marks (0 to ${q.maxMarks}) for Question ${q.order} before saving.`,
      });
      return;
    }
    if (parsedScore < 0 || parsedScore > q.maxMarks) {
      setNotice({
        type: "error",
        text: `Marks for Question ${q.order} must be between 0 and ${q.maxMarks}.`,
      });
      return;
    }
    await saveEvaluations(
      [
        {
          questionId: q.questionId,
          finalScore: parsedScore,
          teacherNotes: draft.notes,
        },
      ],
      `save-${q.questionId}`
    );
  };

  const handleSaveAll = async () => {
    if (!data) return;
    const items: Array<{
      questionId: string;
      finalScore: number;
      teacherNotes: string;
    }> = [];
    for (const q of data.questions) {
      if (!q.isSubjective) continue;
      const draft = drafts[q.questionId];
      if (!draft || draft.score.trim() === "") continue;
      const parsedScore = Number(draft.score);
      if (
        Number.isNaN(parsedScore) ||
        parsedScore < 0 ||
        parsedScore > q.maxMarks
      ) {
        setNotice({
          type: "error",
          text: `Invalid marks for Question ${q.order}. Must be 0 to ${q.maxMarks}.`,
        });
        return;
      }
      items.push({
        questionId: q.questionId,
        finalScore: parsedScore,
        teacherNotes: draft.notes,
      });
    }
    if (items.length === 0) {
      setNotice({
        type: "error",
        text: "Enter marks for at least one descriptive question before saving.",
      });
      return;
    }
    await saveEvaluations(items, "save-all");
  };

  const handleGetQuestionAiSuggestion = async (q: WorkspaceQuestion) => {
    setBusyKey(`ai-${q.questionId}`);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/teacher/exams/${examId}/evaluate-question`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            q.answer?.id
              ? { answerId: q.answer.id }
              : { studentId, questionId: q.questionId }
          ),
        }
      );
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? "AI suggestion request failed.");
      }
      setNotice({
        type: "success",
        text: `AI suggestion generated for Question ${q.order}. Your manual marks were not overwritten.`,
      });
      setReloadTick((t) => t + 1);
    } catch (err) {
      setNotice({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "AI suggestion request failed.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleGenerateStudentAiFeedback = async () => {
    setBusyKey("ai-student");
    setNotice(null);
    try {
      const res = await fetch(
        `/api/teacher/exams/${examId}/students/${studentId}/ai-feedback`,
        { method: "POST" }
      );
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? "Failed to generate AI feedback.");
      }
      setNotice({
        type: "success",
        text: "AI feedback suggestions generated for this student. Review and apply selectively—manual marks were not overwritten.",
      });
      setReloadTick((t) => t + 1);
    } catch (err) {
      setNotice({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to generate AI feedback.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleCompleteEvaluation = async () => {
    setBusyKey("complete");
    setNotice(null);
    try {
      const res = await fetch(`/api/teacher/exams/${examId}/complete-evaluation`, {
        method: "POST",
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? "Cannot complete evaluation yet.");
      }
      setNotice({
        type: "success",
        text: "Examination evaluation marked complete. You may now publish results.",
      });
      setReloadTick((t) => t + 1);
    } catch (err) {
      setNotice({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Cannot complete evaluation yet.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handlePublishResult = async () => {
    setBusyKey("publish");
    setNotice(null);
    try {
      const res = await fetch(`/api/teacher/exams/${examId}/publish-results`, {
        method: "POST",
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? "Unable to publish results.");
      }
      setPublishOpen(false);
      setNotice({
        type: "success",
        text: "Results published! Scores are now visible to students.",
      });
      setReloadTick((t) => t + 1);
    } catch (err) {
      setPublishOpen(false);
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Unable to publish results.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSubmitAmendment = async () => {
    if (!amendTarget) return;
    const score = Number(amendScore);
    if (Number.isNaN(score) || score < 0 || score > amendTarget.maxMarks) {
      setNotice({
        type: "error",
        text: `Corrected score must be between 0 and ${amendTarget.maxMarks}.`,
      });
      return;
    }
    if (amendReason.trim().length < 5) {
      setNotice({
        type: "error",
        text: "Provide a clear reason (at least 5 characters) for the amendment.",
      });
      return;
    }

    setBusyKey("amend");
    setNotice(null);
    try {
      const res = await fetch(
        `/api/teacher/exams/${examId}/evaluations/${amendTarget.evaluationId}/amend`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            correctedScore: score,
            reason: amendReason.trim(),
            teacherNotes: amendNotes.trim() || undefined,
          }),
        }
      );
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? "Failed to amend score.");
      }
      setAmendTarget(null);
      setAmendReason("");
      setAmendNotes("");
      setNotice({
        type: "success",
        text: `Post-publication amendment recorded for Question ${amendTarget.questionOrder}.`,
      });
      setReloadTick((t) => t + 1);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to amend score.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <TableSkeleton rows={6} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <Link
          href={`/evaluation/${examId}`}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Back to Student Roster
        </Link>
        <ErrorState
          title="Unable to load student workspace"
          description={error ?? "Student evaluation record not found."}
          onRetry={() => {
            setLoading(true);
            setReloadTick((t) => t + 1);
          }}
        />
      </div>
    );
  }

  const { exam, student, attempt, questions } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <Link
          href={`/evaluation/${examId}`}
          className="inline-flex items-center gap-1 hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Back to {exam.title} Roster
        </Link>
        <div className="flex items-center gap-2">
          <Badge variant="outline">{attempt.status}</Badge>
          {exam.resultsPublished ? (
            <Badge variant="success">Results Published</Badge>
          ) : attempt.evaluationStatus === "COMPLETED" ? (
            <Badge variant="default">Student Evaluated</Badge>
          ) : attempt.evaluationStatus === "IN_PROGRESS" ? (
            <Badge variant="warning">Evaluation In Progress</Badge>
          ) : (
            <Badge variant="secondary">Pending Evaluation</Badge>
          )}
        </div>
      </div>

      <PageHeader
        title={student.name}
        description={`${student.usn ? `${student.usn} • ` : ""}${student.email} • ${exam.title} (${exam.subject})`}
        badge={
          attempt.submittedAt
            ? `Submitted ${new Date(attempt.submittedAt).toLocaleString()}`
            : undefined
        }
        actions={
          !exam.resultsPublished ? (
            <div className="flex flex-wrap items-center gap-2">
              {attempt.descriptiveCount > 0 && (
                <>
                  <Button
                    variant="outline"
                    disabled={busyKey !== null}
                    onClick={handleGenerateStudentAiFeedback}
                  >
                    {busyKey === "ai-student" ? (
                      <Loader2 className="mr-2 size-4 animate-spin" />
                    ) : (
                      <Sparkles className="mr-2 size-4" />
                    )}
                    Generate AI Feedback for This Student
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={busyKey !== null}
                    onClick={handleSaveAll}
                  >
                    {busyKey === "save-all" ? (
                      <Loader2 className="mr-2 size-4 animate-spin" />
                    ) : (
                      <Save className="mr-2 size-4" />
                    )}
                    Save All Changes
                  </Button>
                </>
              )}
              {exam.evaluationJobStatus !== "COMPLETED" && (
                <Button
                  variant="outline"
                  disabled={busyKey !== null}
                  onClick={handleCompleteEvaluation}
                >
                  {busyKey === "complete" ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : (
                    <ClipboardCheck className="mr-2 size-4" />
                  )}
                  Complete Evaluation
                </Button>
              )}
              <Button
                disabled={busyKey !== null}
                onClick={() => setPublishOpen(true)}
              >
                <Send className="mr-2 size-4" />
                Publish Result
              </Button>
            </div>
          ) : undefined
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

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Objective Score"
          value={`${attempt.objectiveScore} / ${attempt.objectiveMaxMarks}`}
          subtitle="Auto-graded MCQs"
          icon={CheckCircle2}
        />
        <StatCard
          title="Descriptive Score"
          value={`${attempt.descriptiveScore} / ${attempt.descriptiveMaxMarks}`}
          subtitle="Teacher verified"
          icon={UserCheck}
        />
        <StatCard
          title="Total Score"
          value={`${attempt.totalScore} / ${exam.totalMarks}`}
          subtitle="Current verified total"
          icon={ClipboardCheck}
        />
        <StatCard
          title="Descriptive Progress"
          value={`${attempt.reviewedDescriptiveCount} / ${attempt.descriptiveCount}`}
          subtitle="Questions evaluated"
          icon={History}
        />
      </div>

      <div className="space-y-4">
        {questions.map((q) => {
          const draft = drafts[q.questionId] ?? { score: "", notes: "" };
          const ev = q.evaluation;
          const aiPayload = ev?.aiPayload;

          return (
            <Card key={q.questionId}>
              <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">Q{q.order}</Badge>
                    <Badge variant="secondary">{q.type}</Badge>
                    <Badge variant="outline">Max: {q.maxMarks} marks</Badge>
                    {q.isSubjective && ev?.status === "REVIEWED" && (
                      <Badge variant="success">Teacher Evaluated</Badge>
                    )}
                    {q.isSubjective && ev?.status === "AMENDED" && (
                      <Badge variant="warning">Amended</Badge>
                    )}
                    {q.isSubjective &&
                      (!ev || ev.status === "PENDING" || ev.status === "AI_GRADED") && (
                        <Badge variant="secondary">Pending Manual Marks</Badge>
                      )}
                  </div>
                  <CardTitle className="pt-1 text-base font-medium leading-relaxed">
                    {q.prompt}
                  </CardTitle>
                </div>

                {!q.isSubjective && (
                  <div className="shrink-0 rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-sm font-semibold">
                    Auto-Graded: {q.answer?.autoScore ?? 0} / {q.maxMarks}
                  </div>
                )}
              </CardHeader>

              <CardContent className="space-y-4">
                {!q.isSubjective ? (
                  <div className="space-y-2">
                    <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Options & Student Selection (Read-Only)
                    </div>
                    <div className="grid gap-2">
                      {q.options.map((opt) => {
                        const isSelected =
                          q.type === "MCQ"
                            ? q.answer?.selectedOptionId === opt.id
                            : q.answer?.selectedOptionIds.includes(opt.id);
                        return (
                          <div
                            key={opt.id}
                            className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${
                              opt.isCorrect
                                ? "border-emerald-500/40 bg-emerald-500/10"
                                : isSelected
                                  ? "border-destructive/40 bg-destructive/10"
                                  : "border-border/60 bg-background"
                            }`}
                          >
                            <span>
                              <strong className="mr-2">{opt.label}.</strong>
                              {opt.text}
                            </span>
                            <div className="flex items-center gap-2 text-xs">
                              {isSelected && (
                                <Badge variant="outline">Selected</Badge>
                              )}
                              {opt.isCorrect && (
                                <Badge variant="success">Correct</Badge>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Student Response
                      </div>
                      <div className="rounded-lg border border-border/70 bg-muted/30 p-3.5 text-sm whitespace-pre-wrap">
                        {q.answer?.textResponse?.trim()
                          ? q.answer.textResponse
                          : "No response submitted by student."}
                      </div>
                    </div>

                    {/* Optional AI Suggestion Box */}
                    <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <Sparkles className="size-4 text-primary" />
                          <span>Optional AI Rubric Suggestion</span>
                          {ev?.aiScore !== null && ev?.aiScore !== undefined && (
                            <Badge variant="outline">
                              Suggested: {ev.aiScore} / {q.maxMarks}
                            </Badge>
                          )}
                          {ev?.confidence !== null &&
                            ev?.confidence !== undefined && (
                              <Badge variant="secondary">
                                Confidence: {Math.round(ev.confidence * 100)}%
                              </Badge>
                            )}
                        </div>
                        {!exam.resultsPublished && (
                          <div className="flex items-center gap-2">
                            {ev?.aiScore !== null && ev?.aiScore !== undefined && (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [q.questionId]: {
                                      score: String(ev.aiScore ?? ""),
                                      notes:
                                        prev[q.questionId]?.notes ||
                                        ev.aiFeedback ||
                                        "",
                                    },
                                  }))
                                }
                              >
                                Apply Suggestion to Draft
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyKey !== null}
                              onClick={() => handleGetQuestionAiSuggestion(q)}
                            >
                              {busyKey === `ai-${q.questionId}` ? (
                                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                              ) : (
                                <Sparkles className="mr-1.5 size-3.5" />
                              )}
                              Get AI Suggestion
                            </Button>
                          </div>
                        )}
                      </div>

                      {ev?.aiFeedback ? (
                        <div className="space-y-2 text-xs text-muted-foreground">
                          <p className="text-sm text-foreground">
                            {ev.aiFeedback}
                          </p>
                          {aiPayload?.strengths &&
                            aiPayload.strengths.length > 0 && (
                              <div>
                                <strong className="text-emerald-600 dark:text-emerald-400">
                                  Strengths:
                                </strong>{" "}
                                {aiPayload.strengths.join("; ")}
                              </div>
                            )}
                          {aiPayload?.weaknesses &&
                            aiPayload.weaknesses.length > 0 && (
                              <div>
                                <strong className="text-amber-600 dark:text-amber-400">
                                  Weaknesses:
                                </strong>{" "}
                                {aiPayload.weaknesses.join("; ")}
                              </div>
                            )}
                          {aiPayload?.missingConcepts &&
                            aiPayload.missingConcepts.length > 0 && (
                              <div>
                                <strong className="text-destructive">
                                  Missing Concepts:
                                </strong>{" "}
                                {aiPayload.missingConcepts.join("; ")}
                              </div>
                            )}
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          No AI suggestion generated yet. Manual marks are
                          always authoritative; click &ldquo;Get AI Suggestion&rdquo;
                          if you want an optional rubric-based recommendation.
                        </p>
                      )}
                    </div>

                    {/* Teacher Manual Evaluation Form */}
                    <div className="grid gap-4 rounded-lg border border-border p-4 sm:grid-cols-[180px_1fr]">
                      <div className="space-y-1.5">
                        <Label htmlFor={`score-${q.questionId}`}>
                          Teacher Marks (0–{q.maxMarks})
                        </Label>
                        <Input
                          id={`score-${q.questionId}`}
                          type="number"
                          min={0}
                          max={q.maxMarks}
                          step="0.5"
                          disabled={exam.resultsPublished}
                          value={draft.score}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [q.questionId]: {
                                ...draft,
                                score: e.target.value,
                              },
                            }))
                          }
                          placeholder={`0 - ${q.maxMarks}`}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor={`notes-${q.questionId}`}>
                          Teacher Feedback / Notes
                        </Label>
                        <Textarea
                          id={`notes-${q.questionId}`}
                          rows={2}
                          disabled={exam.resultsPublished}
                          value={draft.notes}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [q.questionId]: {
                                ...draft,
                                notes: e.target.value,
                              },
                            }))
                          }
                          placeholder="Add feedback or justification for the awarded marks..."
                        />
                      </div>

                      <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="text-xs text-muted-foreground">
                          {ev?.finalScore !== null &&
                          ev?.finalScore !== undefined
                            ? `Saved final score: ${ev.finalScore} / ${q.maxMarks}`
                            : "Not yet saved by teacher."}
                        </div>
                        {!exam.resultsPublished ? (
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyKey !== null}
                            onClick={() => handleSaveSingle(q)}
                          >
                            {busyKey === `save-${q.questionId}` ? (
                              <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                            ) : (
                              <Save className="mr-1.5 size-3.5" />
                            )}
                            Save Answer Evaluation
                          </Button>
                        ) : (
                          ev?.id && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setAmendTarget({
                                  evaluationId: ev.id,
                                  questionOrder: q.order,
                                  maxMarks: q.maxMarks,
                                  currentScore: ev.finalScore ?? 0,
                                });
                                setAmendScore(String(ev.finalScore ?? 0));
                                setAmendNotes(ev.teacherNotes ?? "");
                                setAmendReason("");
                              }}
                            >
                              <Edit3 className="mr-1.5 size-3.5" />
                              Amend Published Marks
                            </Button>
                          )
                        )}
                      </div>
                    </div>

                    {ev?.amendments && ev.amendments.length > 0 && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs space-y-1">
                        <div className="font-semibold text-amber-700 dark:text-amber-300">
                          Post-Publication Audit Amendments
                        </div>
                        {ev.amendments.map((am) => (
                          <div key={am.id} className="text-muted-foreground">
                            {am.previousScore ?? 0} →{" "}
                            <strong className="text-foreground">
                              {am.correctedScore}
                            </strong>{" "}
                            by {am.amendedBy?.name ?? "Faculty"} on{" "}
                            {new Date(am.createdAt).toLocaleString()} — Reason:{" "}
                            {am.reason}
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Publish Confirmation Dialog */}
      <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publish Examination Results?</DialogTitle>
            <DialogDescription>
              Publishing results requires every submitted student&apos;s
              descriptive answers to be evaluated by a teacher. Once published,
              students can view their results and further edits require an
              audited amendment.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPublishOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={busyKey === "publish"}
              onClick={handlePublishResult}
            >
              {busyKey === "publish" && (
                <Loader2 className="mr-2 size-4 animate-spin" />
              )}
              Confirm & Publish Results
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Post-Publication Amendment Dialog */}
      <Dialog
        open={Boolean(amendTarget)}
        onOpenChange={(open) => !open && setAmendTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Amend Published Marks (Question {amendTarget?.questionOrder})
            </DialogTitle>
            <DialogDescription>
              Current score: {amendTarget?.currentScore} /{" "}
              {amendTarget?.maxMarks}. All post-publication amendments are
              permanently logged in the audit trail.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="amend-score">
                Corrected Score (0–{amendTarget?.maxMarks})
              </Label>
              <Input
                id="amend-score"
                type="number"
                min={0}
                max={amendTarget?.maxMarks}
                step="0.5"
                value={amendScore}
                onChange={(e) => setAmendScore(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="amend-reason">Audit Reason (Required)</Label>
              <Textarea
                id="amend-reason"
                rows={2}
                value={amendReason}
                onChange={(e) => setAmendReason(e.target.value)}
                placeholder="Explain why the published score is being amended..."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="amend-notes">Updated Teacher Notes</Label>
              <Textarea
                id="amend-notes"
                rows={2}
                value={amendNotes}
                onChange={(e) => setAmendNotes(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAmendTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={busyKey === "amend"}
              onClick={handleSubmitAmendment}
            >
              {busyKey === "amend" && (
                <Loader2 className="mr-2 size-4 animate-spin" />
              )}
              Record Amendment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
