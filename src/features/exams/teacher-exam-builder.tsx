"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  Loader2,
  Plus,
  Send,
  Trash2,
  Users,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { ExamEvaluationRosterClient } from "@/features/evaluation/exam-evaluation-roster-client";
import { TeacherAnalyticsDashboard } from "@/features/analytics/teacher-analytics-dashboard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

type QuestionType = "MCQ" | "MULTI_SELECT" | "SHORT_ANSWER" | "DESCRIPTIVE";

interface QuestionOption {
  id: string;
  label: string;
  text: string;
  isCorrect: boolean;
}

interface QuestionItem {
  id: string;
  type: QuestionType;
  prompt: string;
  maxMarks: number;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  explanation: string | null;
  order: number;
  options: QuestionOption[];
  rubric: {
    criteria: { name: string; marks: number }[];
    sampleAnswer: string | null;
  } | null;
}

interface ExamAttemptRow {
  id: string;
  studentId: string;
  status: string;
  startedAt: string | null;
  submittedAt: string | null;
  totalScore: number | null;
  riskLevel: string;
  student: {
    id: string;
    name: string;
    email: string;
    studentProfile?: { usn: string | null } | null;
  };
}

interface ExamDetail {
  id: string;
  code: string;
  title: string;
  description: string | null;
  instructions: string | null;
  durationMinutes: number;
  startsAt: string;
  endsAt: string;
  status: string;
  totalMarks: number;
  resultsPublished: boolean;
  evaluationJobStatus: string;
  lifecycleStage: string;
  activeAttemptCount: number;
  submittedCount: number;
  evaluatedStudentsCount: number;
  pendingStudentsCount: number;
  attempts: ExamAttemptRow[];
  questions: QuestionItem[];
  _count: { attempts: number };
}

export function TeacherExamBuilder({ examId }: { examId: string }) {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") ?? "overview";
  const [activeTab, setActiveTab] = React.useState(
    ["overview", "participants", "evaluation", "analytics", "results"].includes(
      initialTab
    )
      ? initialTab
      : "overview"
  );
  const [exam, setExam] = React.useState<ExamDetail | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [actionMsg, setActionMsg] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [completeModalOpen, setCompleteModalOpen] = React.useState(false);
  const [earlyWarning, setEarlyWarning] = React.useState<string | null>(null);

  // Question modal state
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [qType, setQType] = React.useState<QuestionType>("MCQ");
  const [qPrompt, setQPrompt] = React.useState("");
  const [qMarks, setQMarks] = React.useState("5");
  const [qDifficulty, setQDifficulty] = React.useState<
    "EASY" | "MEDIUM" | "HARD"
  >("MEDIUM");
  const [qOptions, setQOptions] = React.useState([
    { label: "A", text: "", isCorrect: true },
    { label: "B", text: "", isCorrect: false },
    { label: "C", text: "", isCorrect: false },
    { label: "D", text: "", isCorrect: false },
  ]);
  const [rubricCriteria, setRubricCriteria] = React.useState([
    { name: "Core concept accuracy", marks: 5 },
  ]);
  const [sampleAnswer, setSampleAnswer] = React.useState("");
  const [modalError, setModalError] = React.useState<string | null>(null);

  const [reloadTick, setReloadTick] = React.useState(0);

  const loadExam = React.useCallback(() => {
    setReloadTick((t) => t + 1);
  }, []);

  React.useEffect(() => {
    let active = true;
    fetch(`/api/teacher/exams/${examId}`)
      .then(async (res) => {
        const data = (await res.json()) as { exam?: ExamDetail; error?: string };
        if (!res.ok || !data.exam) {
          throw new Error(data.error ?? "Failed to load examination.");
        }
        if (active) {
          setError(null);
          setExam(data.exam);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load examination."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [examId, reloadTick]);

  const openNewQuestion = () => {
    setEditingId(null);
    setQType("MCQ");
    setQPrompt("");
    setQMarks("5");
    setQDifficulty("MEDIUM");
    setQOptions([
      { label: "A", text: "", isCorrect: true },
      { label: "B", text: "", isCorrect: false },
      { label: "C", text: "", isCorrect: false },
      { label: "D", text: "", isCorrect: false },
    ]);
    setRubricCriteria([{ name: "Core concept accuracy", marks: 5 }]);
    setSampleAnswer("");
    setModalError(null);
    setModalOpen(true);
  };

  const openEditQuestion = (q: QuestionItem) => {
    setEditingId(q.id);
    setQType(q.type);
    setQPrompt(q.prompt);
    setQMarks(String(q.maxMarks));
    setQDifficulty(q.difficulty);
    setQOptions(
      q.options.length > 0
        ? q.options.map((o) => ({
            label: o.label,
            text: o.text,
            isCorrect: o.isCorrect,
          }))
        : [
            { label: "A", text: "", isCorrect: true },
            { label: "B", text: "", isCorrect: false },
          ]
    );
    setRubricCriteria(
      q.rubric?.criteria?.length
        ? q.rubric.criteria
        : [{ name: "Core concept accuracy", marks: q.maxMarks }]
    );
    setSampleAnswer(q.rubric?.sampleAnswer ?? "");
    setModalError(null);
    setModalOpen(true);
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setBusy(true);

    const isObjective = qType === "MCQ" || qType === "MULTI_SELECT";
    const payload = {
      type: qType,
      prompt: qPrompt,
      maxMarks: Number(qMarks),
      difficulty: qDifficulty,
      ...(isObjective
        ? { options: qOptions.filter((o) => o.text.trim().length > 0) }
        : {
            rubric: {
              criteria: rubricCriteria.filter((c) => c.name.trim().length > 0),
              sampleAnswer: sampleAnswer.trim() || undefined,
            },
          }),
    };

    try {
      const url = editingId
        ? `/api/teacher/exams/${examId}/questions/${editingId}`
        : `/api/teacher/exams/${examId}/questions`;
      const res = await fetch(url, {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setModalError(data.error ?? "Failed to save question.");
        setBusy(false);
        return;
      }
      setModalOpen(false);
      await loadExam();
    } catch {
      setModalError("Network error while saving question.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/teacher/exams/${examId}/questions/${questionId}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        await loadExam();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (nextStatus: string) => {
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await fetch(`/api/teacher/exams/${examId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setActionMsg(data.error ?? "Unable to update examination status.");
      } else {
        setActionMsg(`Examination transitioned to ${nextStatus}.`);
        await loadExam();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleMarkExamCompleted = async (forceEarlyCompletion = false) => {
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await fetch(`/api/teacher/exams/${examId}/complete-exam`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceEarlyCompletion }),
      });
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
        setCompleteModalOpen(false);
        setEarlyWarning(null);
        setActionMsg(data.error ?? "Unable to mark examination as completed.");
        return;
      }
      setCompleteModalOpen(false);
      setEarlyWarning(null);
      setActionMsg(
        "Examination marked as completed. Evaluation is now open—results remain unpublished until you explicitly publish them."
      );
      await loadExam();
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <TableSkeleton rows={4} />;
  if (error || !exam) {
    return (
      <ErrorState
        description={error ?? "Examination unavailable."}
        onRetry={loadExam}
      />
    );
  }

  const isDraft = exam.status === "DRAFT";
  const canMarkCompleted =
    exam.status !== "DRAFT" &&
    exam.status !== "COMPLETED" &&
    exam.status !== "ARCHIVED";

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${exam.code}: ${exam.title}`}
        description={`Duration: ${exam.durationMinutes} mins · Total Marks: ${exam.totalMarks} · Attempts: ${exam._count.attempts}`}
        badge={exam.lifecycleStage || exam.status}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/teacher/exams">
                <ArrowLeft className="size-3.5" />
                Back
              </Link>
            </Button>
            {isDraft ? (
              <>
                <Button variant="outline" size="sm" onClick={openNewQuestion}>
                  <Plus className="size-4" />
                  Add Question
                </Button>
                <Button
                  size="sm"
                  disabled={busy || exam.questions.length === 0}
                  onClick={() => handleStatusChange("PUBLISHED")}
                >
                  <Send className="size-3.5" />
                  Publish Examination
                </Button>
              </>
            ) : null}
            {canMarkCompleted ? (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setEarlyWarning(null);
                  setCompleteModalOpen(true);
                }}
              >
                <CheckCircle2 className="size-3.5" />
                Mark Exam Completed
              </Button>
            ) : null}
            {exam.status === "COMPLETED" ? (
              <Button size="sm" onClick={() => setActiveTab("evaluation")}>
                <ClipboardCheck className="size-3.5" />
                {exam.resultsPublished
                  ? "View Results / Evaluation"
                  : exam.lifecycleStage === "EVALUATION_COMPLETED"
                    ? "Publish Results"
                    : exam.lifecycleStage === "EVALUATION_IN_PROGRESS"
                      ? "Continue Evaluation"
                      : "Evaluate Examination"}
              </Button>
            ) : null}
            <Button size="sm" variant="outline" asChild>
              <a href={`/api/teacher/exams/${exam.id}/export?type=results`} download>
                <Download className="size-3.5" />
                Export Results CSV
              </a>
            </Button>
          </div>
        }
      />

      {actionMsg ? (
        <div className="rounded-lg border border-border bg-card px-4 py-2.5 text-xs font-medium text-foreground">
          {actionMsg}
        </div>
      ) : null}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="flex flex-wrap h-auto">
          <TabsTrigger value="overview">Overview &amp; Questions</TabsTrigger>
          <TabsTrigger value="participants">
            Participants ({exam.attempts?.length ?? exam._count.attempts})
          </TabsTrigger>
          <TabsTrigger value="evaluation">
            Evaluation ({exam.evaluatedStudentsCount ?? 0}/{exam.submittedCount ?? 0})
          </TabsTrigger>
          <TabsTrigger value="analytics">Analytics</TabsTrigger>
          <TabsTrigger value="results">Results</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">

      <Card>
        <CardHeader>
          <CardTitle>Questions ({exam.questions.length})</CardTitle>
          <CardDescription>
            {isDraft
              ? "Add, edit, or delete questions before publishing."
              : "This examination is locked because it has been published."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {exam.questions.length === 0 ? (
            <EmptyState
              title="No questions added yet"
              description="Add MCQ, multi-select, short-answer, or descriptive questions."
              action={
                isDraft ? (
                  <Button size="sm" onClick={openNewQuestion}>
                    <Plus className="size-4" />
                    Add First Question
                  </Button>
                ) : null
              }
            />
          ) : (
            exam.questions.map((q) => (
              <div
                key={q.id}
                className="rounded-xl border border-border bg-background p-4 space-y-3"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-primary">
                        Q{q.order}
                      </span>
                      <Badge variant="secondary">{q.type}</Badge>
                      <Badge variant="outline">{q.difficulty}</Badge>
                      <span className="font-mono text-xs text-muted-foreground">
                        {q.maxMarks} marks
                      </span>
                    </div>
                    <p className="text-sm font-medium text-foreground">
                      {q.prompt}
                    </p>
                  </div>

                  {isDraft ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openEditQuestion(q)}
                      >
                        <Edit3 className="size-3.5" />
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteQuestion(q.id)}
                        className="text-destructive hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                        Delete
                      </Button>
                    </div>
                  ) : null}
                </div>

                {q.options.length > 0 ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {q.options.map((opt) => (
                      <div
                        key={opt.id}
                        className={`rounded-lg border px-3 py-2 text-xs ${
                          opt.isCorrect
                            ? "border-emerald-300 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                            : "border-border text-muted-foreground"
                        }`}
                      >
                        <span className="font-mono font-semibold mr-1.5">
                          {opt.label}.
                        </span>
                        {opt.text}
                      </div>
                    ))}
                  </div>
                ) : null}

                {q.rubric?.criteria?.length ? (
                  <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      Rubric:{" "}
                    </span>
                    {q.rubric.criteria
                      .map((c) => `${c.name} (${c.marks}m)`)
                      .join(" · ")}
                  </div>
                ) : null}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Question Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingId ? "Edit Question" : "Add Question"}
            </DialogTitle>
            <DialogDescription>
              Configure question type, marks, options, or grading rubric.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveQuestion} className="space-y-4">
            {modalError ? (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                {modalError}
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="q-type">Type</Label>
                <select
                  id="q-type"
                  value={qType}
                  onChange={(e) => setQType(e.target.value as QuestionType)}
                  className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm"
                >
                  <option value="MCQ">MCQ (Single Choice)</option>
                  <option value="MULTI_SELECT">Multi-Select</option>
                  <option value="SHORT_ANSWER">Short Answer</option>
                  <option value="DESCRIPTIVE">Descriptive</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="q-marks">Max Marks</Label>
                <Input
                  id="q-marks"
                  type="number"
                  min={1}
                  step="0.5"
                  value={qMarks}
                  onChange={(e) => setQMarks(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="q-diff">Difficulty</Label>
                <select
                  id="q-diff"
                  value={qDifficulty}
                  onChange={(e) =>
                    setQDifficulty(
                      e.target.value as "EASY" | "MEDIUM" | "HARD"
                    )
                  }
                  className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm"
                >
                  <option value="EASY">Easy</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HARD">Hard</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="q-prompt">Question Prompt</Label>
              <textarea
                id="q-prompt"
                rows={3}
                value={qPrompt}
                onChange={(e) => setQPrompt(e.target.value)}
                required
                className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            {qType === "MCQ" || qType === "MULTI_SELECT" ? (
              <div className="space-y-2">
                <Label>
                  Options (mark{" "}
                  {qType === "MCQ" ? "exact 1 correct" : "1+ correct"})
                </Label>
                {qOptions.map((opt, idx) => (
                  <div key={opt.label} className="flex items-center gap-2">
                    <input
                      type={qType === "MCQ" ? "radio" : "checkbox"}
                      name="correctOpt"
                      checked={opt.isCorrect}
                      onChange={() => {
                        setQOptions((prev) =>
                          prev.map((o, i) =>
                            qType === "MCQ"
                              ? { ...o, isCorrect: i === idx }
                              : i === idx
                                ? { ...o, isCorrect: !o.isCorrect }
                                : o
                          )
                        );
                      }}
                      aria-label={`Mark option ${opt.label} correct`}
                    />
                    <span className="font-mono text-xs font-semibold w-5">
                      {opt.label}
                    </span>
                    <Input
                      placeholder={`Option ${opt.label} text`}
                      value={opt.text}
                      onChange={(e) =>
                        setQOptions((prev) =>
                          prev.map((o, i) =>
                            i === idx ? { ...o, text: e.target.value } : o
                          )
                        )
                      }
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Evaluation Rubric Criteria</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setRubricCriteria((prev) => [
                        ...prev,
                        { name: "", marks: 2 },
                      ])
                    }
                  >
                    <Plus className="size-3.5" />
                    Add Criterion
                  </Button>
                </div>
                {rubricCriteria.map((c, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <Input
                      placeholder="Criterion description"
                      value={c.name}
                      onChange={(e) =>
                        setRubricCriteria((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, name: e.target.value } : item
                          )
                        )
                      }
                    />
                    <Input
                      type="number"
                      className="w-24"
                      min={1}
                      value={c.marks}
                      onChange={(e) =>
                        setRubricCriteria((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, marks: Number(e.target.value) }
                              : item
                          )
                        )
                      }
                    />
                  </div>
                ))}
                <div className="space-y-1.5">
                  <Label htmlFor="q-sample">Reference / Sample Answer</Label>
                  <textarea
                    id="q-sample"
                    rows={2}
                    value={sampleAnswer}
                    onChange={(e) => setSampleAnswer(e.target.value)}
                    className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm"
                  />
                </div>
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  "Save Question"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
        </TabsContent>

        <TabsContent value="participants" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="size-4" />
                Participants &amp; Submissions
              </CardTitle>
              <CardDescription>
                Live attempt status, submission timestamps, and risk levels for this examination.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {!exam.attempts || exam.attempts.length === 0 ? (
                <div className="p-6 text-sm text-muted-foreground">
                  No students have started this examination yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3 font-medium">Student</th>
                        <th className="px-4 py-3 font-medium">Attempt Status</th>
                        <th className="px-4 py-3 font-medium">Submitted</th>
                        <th className="px-4 py-3 font-medium">Risk Tier</th>
                        <th className="px-4 py-3 text-right font-medium">Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {exam.attempts.map((att) => (
                        <tr key={att.id}>
                          <td className="px-4 py-3">
                            <div className="font-medium">{att.student.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {att.student.studentProfile?.usn
                                ? `${att.student.studentProfile.usn} • `
                                : ""}
                              {att.student.email}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="outline">{att.status}</Badge>
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {att.submittedAt
                              ? new Date(att.submittedAt).toLocaleString()
                              : "In progress"}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="secondary">{att.riskLevel}</Badge>
                          </td>
                          <td className="px-4 py-3 text-right font-mono">
                            {att.totalScore !== null
                              ? `${att.totalScore} / ${exam.totalMarks}`
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="evaluation" className="space-y-4">
          {exam.status !== "COMPLETED" ? (
            <Card>
              <CardHeader>
                <CardTitle>Evaluation Not Yet Open</CardTitle>
                <CardDescription>
                  Mark the examination as completed first to end attempt intake and begin grading student responses.
                </CardDescription>
              </CardHeader>
              {canMarkCompleted && (
                <CardContent>
                  <Button
                    onClick={() => {
                      setEarlyWarning(null);
                      setCompleteModalOpen(true);
                    }}
                  >
                    <CheckCircle2 className="mr-2 size-4" />
                    Mark Exam Completed
                  </Button>
                </CardContent>
              )}
            </Card>
          ) : (
            <ExamEvaluationRosterClient examId={exam.id} />
          )}
        </TabsContent>

        <TabsContent value="analytics" className="space-y-4">
          <TeacherAnalyticsDashboard scopedExamId={exam.id} embedded />
        </TabsContent>

        <TabsContent value="results" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Results &amp; Publication Status</CardTitle>
              <CardDescription>
                Results remain hidden from students until all descriptive answers are evaluated and you explicitly publish them.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <Badge variant={exam.resultsPublished ? "success" : "secondary"}>
                  {exam.resultsPublished
                    ? "Results Published to Students"
                    : "Unpublished"}
                </Badge>
                <span className="text-muted-foreground">
                  Evaluated Students: {exam.evaluatedStudentsCount} /{" "}
                  {exam.submittedCount}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" asChild>
                  <Link href={`/evaluation/${exam.id}`}>
                    <ClipboardCheck className="mr-2 size-4" />
                    Open Full Evaluation Workspace
                  </Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link href={`/teacher/exams/${exam.id}?tab=analytics`} onClick={() => setActiveTab("analytics")}>
                    <BarChart3 className="mr-2 size-4" />
                    View Analytics
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog
        open={completeModalOpen}
        onOpenChange={(open) => {
          if (!open) {
            setCompleteModalOpen(false);
            setEarlyWarning(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark {exam.code} as Completed?</DialogTitle>
            <DialogDescription>
              {earlyWarning ? (
                <span className="font-medium text-amber-600 dark:text-amber-400">
                  {earlyWarning}
                </span>
              ) : (
                "Marking the examination as completed ends the exam-taking phase, stops accepting new attempts, preserves all submitted answers, and opens the Evaluation tab."
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setCompleteModalOpen(false);
                setEarlyWarning(null);
              }}
            >
              Cancel
            </Button>
            {earlyWarning ? (
              <Button
                variant="destructive"
                disabled={busy}
                onClick={() => handleMarkExamCompleted(true)}
              >
                {busy && <Loader2 className="mr-2 size-4 animate-spin" />}
                Confirm Early Completion
              </Button>
            ) : (
              <Button
                disabled={busy}
                onClick={() => handleMarkExamCompleted(false)}
              >
                {busy && <Loader2 className="mr-2 size-4 animate-spin" />}
                Confirm Mark Completed
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
