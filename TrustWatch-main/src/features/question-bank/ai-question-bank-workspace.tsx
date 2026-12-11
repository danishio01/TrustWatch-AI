"use client";

import * as React from "react";
import {
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  GeneratedPaperPayload,
  GeneratedQuestion,
} from "@/lib/validations/question-generation";

interface MaterialItem {
  id: string;
  title: string;
  fileName: string;
  fileSizeBytes: number;
  createdAt: string;
}

interface GeneratedPaperItem {
  id: string;
  status:
    | "QUEUED"
    | "PROCESSING"
    | "READY_FOR_REVIEW"
    | "APPROVED"
    | "PUBLISHED"
    | "FAILED";
  modelUsed: string;
  errorMessage: string | null;
  examinationId: string | null;
  promptConfig: {
    subject?: string;
    topic?: string;
    sourceType?: "PDF" | "TEXT" | "HYBRID";
  };
  generatedPayload: GeneratedPaperPayload | Record<string, never>;
  createdAt: string;
  material: { id: string; title: string; fileName: string } | null;
}

export function AiQuestionBankWorkspace() {
  const [materials, setMaterials] = React.useState<MaterialItem[]>([]);
  const [papers, setPapers] = React.useState<GeneratedPaperItem[]>([]);
  const [selectedPaperId, setSelectedPaperId] = React.useState<string | null>(
    null
  );
  const [reloadTick, setReloadTick] = React.useState(0);

  // Upload state
  const [uploadProgress, setUploadProgress] = React.useState<number | null>(
    null
  );
  const [uploadError, setUploadError] = React.useState<string | null>(null);

  // Generation config state
  const [sourceType, setSourceType] = React.useState<"TEXT" | "PDF" | "HYBRID">(
    "TEXT"
  );
  const [materialId, setMaterialId] = React.useState("");
  const [sourceText, setSourceText] = React.useState("");
  const [subject, setSubject] = React.useState("");
  const [topic, setTopic] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [difficulty, setDifficulty] = React.useState<
    "EASY" | "MEDIUM" | "HARD" | "MIXED"
  >("MEDIUM");
  const [questionCount, setQuestionCount] = React.useState("5");
  const [marksPerQuestion, setMarksPerQuestion] = React.useState("5");
  const [totalMarks, setTotalMarks] = React.useState("25");
  const [language, setLanguage] = React.useState("English");
  const [selectedTypes, setSelectedTypes] = React.useState<string[]>([
    "MCQ",
    "DESCRIPTIVE",
  ]);
  const [instructions, setInstructions] = React.useState("");
  const [genError, setGenError] = React.useState<string | null>(null);
  const [generating, setGenerating] = React.useState(false);

  // Review / Publish state
  const [editedByPaperId, setEditedByPaperId] = React.useState<
    Record<string, GeneratedQuestion[]>
  >({});
  const [busyPaper, setBusyPaper] = React.useState(false);
  const [reviewMsg, setReviewMsg] = React.useState<string | null>(null);
  const [publishOpen, setPublishOpen] = React.useState(false);
  const [pubCode, setPubCode] = React.useState("CS410");
  const [pubTitle, setPubTitle] = React.useState("");
  const [pubDuration, setPubDuration] = React.useState("60");

  React.useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/teacher/materials").then((r) => r.json()),
      fetch("/api/teacher/question-papers").then((r) => r.json()),
    ])
      .then(
        ([matData, paperData]: [
          { materials?: MaterialItem[] },
          { papers?: GeneratedPaperItem[] },
        ]) => {
          if (!active) return;
          const mats = matData.materials ?? [];
          const paps = paperData.papers ?? [];
          setMaterials(mats);
          setPapers(paps);
          if (mats.length > 0 && !materialId) {
            setMaterialId(mats[0].id);
          }
          if (paps.length > 0 && !selectedPaperId) {
            setSelectedPaperId(paps[0].id);
          }
        }
      )
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [reloadTick, materialId, selectedPaperId]);

  const hasPending = papers.some(
    (p) => p.status === "QUEUED" || p.status === "PROCESSING"
  );
  React.useEffect(() => {
    if (!hasPending) return;
    const t = setInterval(() => setReloadTick((v) => v + 1), 3000);
    return () => clearInterval(t);
  }, [hasPending]);

  const selectedPaper = papers.find((p) => p.id === selectedPaperId) ?? null;
  const payload =
    selectedPaper &&
    "questions" in selectedPaper.generatedPayload &&
    Array.isArray(selectedPaper.generatedPayload.questions)
      ? (selectedPaper.generatedPayload as GeneratedPaperPayload)
      : null;

  const draftQuestions =
    (selectedPaper && editedByPaperId[selectedPaper.id]) ??
    payload?.questions ??
    [];

  const setDraftQuestions = (
    updater:
      | GeneratedQuestion[]
      | ((prev: GeneratedQuestion[]) => GeneratedQuestion[])
  ) => {
    if (!selectedPaper) return;
    setEditedByPaperId((prev) => {
      const current = prev[selectedPaper.id] ?? payload?.questions ?? [];
      const next = typeof updater === "function" ? updater(current) : updater;
      return { ...prev, [selectedPaper.id]: next };
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);

    if (
      file.type !== "application/pdf" &&
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
      setUploadError("Only PDF files are permitted.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setUploadError("PDF exceeds 4 MB size limit.");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);
    formData.append("title", file.name.replace(/\.pdf$/i, ""));

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/teacher/materials");
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        setUploadProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      setUploadProgress(null);
      if (xhr.status >= 200 && xhr.status < 300) {
        const res = JSON.parse(xhr.responseText) as { material: MaterialItem };
        setMaterialId(res.material.id);
        setReloadTick((v) => v + 1);
      } else {
        const err = JSON.parse(xhr.responseText) as { error?: string };
        setUploadError(err.error ?? "Upload failed.");
      }
    };
    xhr.onerror = () => {
      setUploadProgress(null);
      setUploadError("Network error during upload.");
    };
    xhr.send(formData);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenError(null);
    setGenerating(true);

    try {
      const res = await fetch("/api/teacher/question-papers/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceType,
          materialId: sourceType === "TEXT" ? undefined : materialId || undefined,
          sourceText:
            sourceType === "PDF" ? undefined : sourceText.trim() || undefined,
          subject: subject.trim(),
          topic: topic.trim(),
          description: description.trim() || undefined,
          difficulty,
          questionCount: Number(questionCount),
          marksPerQuestion: marksPerQuestion ? Number(marksPerQuestion) : undefined,
          questionTypes: selectedTypes,
          totalMarks: Number(totalMarks),
          language: language.trim() || "English",
          instructions: instructions.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        paperId?: string;
        error?: string;
        issues?: Record<string, string[]>;
      };
      if (!res.ok || !data.paperId) {
        const fieldDetail = data.issues
          ? Object.entries(data.issues)
              .map(([k, msgs]) => `${k}: ${msgs.join(", ")}`)
              .join(" | ")
          : "";
        setGenError(
          fieldDetail
            ? `${data.error ?? "Validation error"} (${fieldDetail})`
            : (data.error ?? "Failed to queue generation.")
        );
      } else {
        setSelectedPaperId(data.paperId);
        setReloadTick((v) => v + 1);
      }
    } catch {
      setGenError("Network error queuing generation.");
    } finally {
      setGenerating(false);
    }
  };

  const persistDraft = async (
    nextQuestions: GeneratedQuestion[],
    approve = false
  ) => {
    if (!selectedPaper || !payload) return;
    setBusyPaper(true);
    setReviewMsg(null);
    try {
      const res = await fetch(
        `/api/teacher/question-papers/${selectedPaper.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            payload: { ...payload, questions: nextQuestions },
            approve,
          }),
        }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setReviewMsg(data.error ?? "Failed to save changes.");
      } else {
        setReviewMsg(
          approve
            ? "Paper approved and ready to publish."
            : "Draft changes saved."
        );
        setReloadTick((v) => v + 1);
      }
    } finally {
      setBusyPaper(false);
    }
  };

  const handleRegenerate = async (mode: "SINGLE" | "ALL", index?: number) => {
    if (!selectedPaper) return;
    setBusyPaper(true);
    setReviewMsg(null);
    try {
      const res = await fetch(
        `/api/teacher/question-papers/${selectedPaper.id}/regenerate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode, questionIndex: index }),
        }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setReviewMsg(data.error ?? "Regeneration failed.");
      } else {
        setReviewMsg(
          mode === "ALL"
            ? "Entire paper queued for regeneration."
            : `Regenerated question #${(index ?? 0) + 1}.`
        );
        setReloadTick((v) => v + 1);
      }
    } finally {
      setBusyPaper(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPaper) return;
    setBusyPaper(true);
    setReviewMsg(null);
    const now = new Date();
    const startsAt = now.toISOString();
    const endsAt = new Date(now.getTime() + 4 * 60 * 60 * 1000).toISOString();
    try {
      const res = await fetch(
        `/api/teacher/question-papers/${selectedPaper.id}/publish`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: pubCode,
            title: pubTitle || payload?.title || "AI Generated Assessment",
            durationMinutes: Number(pubDuration),
            startsAt,
            endsAt,
          }),
        }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setReviewMsg(data.error ?? "Unable to publish.");
      } else {
        setPublishOpen(false);
        setReviewMsg("Examination published to students!");
        setReloadTick((v) => v + 1);
      }
    } finally {
      setBusyPaper(false);
    }
  };

  const addManualQuestion = () => {
    const newQ: GeneratedQuestion = {
      id: crypto.randomUUID(),
      type: "MCQ",
      prompt: "New question prompt — edit before saving.",
      maxMarks: Number(marksPerQuestion) || 5,
      difficulty: "MEDIUM",
      options: [
        { label: "A", text: "Option A", isCorrect: true },
        { label: "B", text: "Option B", isCorrect: false },
        { label: "C", text: "Option C", isCorrect: false },
        { label: "D", text: "Option D", isCorrect: false },
      ],
    };
    setDraftQuestions((prev) => [...prev, newQ]);
  };

  const updateQuestionField = (
    idx: number,
    updater: (q: GeneratedQuestion) => GeneratedQuestion
  ) => {
    setDraftQuestions((prev) => prev.map((q, i) => (i === idx ? updater(q) : q)));
  };

  const canSubmitGeneration =
    !generating &&
    selectedTypes.length > 0 &&
    ((sourceType === "PDF" && Boolean(materialId)) ||
      (sourceType === "TEXT" && sourceText.trim().length >= 30) ||
      (sourceType === "HYBRID" &&
        Boolean(materialId) &&
        sourceText.trim().length >= 30));

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Question Paper Generator"
        description="Generate structured assessments from pasted study text, private PDF materials, or both — then edit, approve, and publish."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => setReloadTick((v) => v + 1)}
          >
            <RefreshCw className="size-3.5" />
            Refresh
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Source Input & Generation Config */}
        <div className="min-w-0 space-y-6 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="size-4 text-primary" />
                1. Source Material &amp; Configuration
              </CardTitle>
              <CardDescription>
                Choose direct text/notes, a private PDF, or combine both.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleGenerate} className="space-y-4">
                {genError ? (
                  <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    {genError}
                  </p>
                ) : null}

                <Tabs
                  value={sourceType}
                  onValueChange={(v) => setSourceType(v as typeof sourceType)}
                >
                  <TabsList className="w-full">
                    <TabsTrigger value="TEXT" className="flex-1">
                      Paste Text
                    </TabsTrigger>
                    <TabsTrigger value="PDF" className="flex-1">
                      PDF Upload
                    </TabsTrigger>
                    <TabsTrigger value="HYBRID" className="flex-1">
                      PDF + Text
                    </TabsTrigger>
                  </TabsList>
                </Tabs>

                {(sourceType === "PDF" || sourceType === "HYBRID") && (
                  <div className="space-y-3 rounded-lg border border-border bg-secondary/20 p-3">
                    <div className="space-y-1.5">
                      <Label className="flex items-center gap-1.5 text-xs">
                        <Upload className="size-3.5 text-primary" />
                        Upload New PDF (Max 4 MB)
                      </Label>
                      <Input
                        type="file"
                        accept="application/pdf,.pdf"
                        onChange={handleFileUpload}
                        aria-label="Upload PDF study material"
                      />
                      {uploadProgress !== null ? (
                        <p className="text-xs text-muted-foreground">
                          Uploading {uploadProgress}%...
                        </p>
                      ) : null}
                      {uploadError ? (
                        <p className="text-xs font-medium text-destructive">
                          {uploadError}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="gen-mat" className="text-xs">
                        Select Uploaded PDF
                      </Label>
                      <select
                        id="gen-mat"
                        value={materialId}
                        onChange={(e) => setMaterialId(e.target.value)}
                        className="h-9 w-full rounded-lg border border-input bg-card px-3 text-sm"
                      >
                        <option value="">Select PDF...</option>
                        {materials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.title} ({m.fileName})
                          </option>
                        ))}
                      </select>
                    </div>

                    {materials.length > 0 ? (
                      <div className="max-h-28 space-y-1 overflow-y-auto">
                        {materials.map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <FileText className="size-3 shrink-0 text-primary" />
                              <span className="truncate">{m.fileName}</span>
                            </span>
                            <button
                              type="button"
                              aria-label={`Delete ${m.fileName}`}
                              onClick={async () => {
                                await fetch(`/api/teacher/materials/${m.id}`, {
                                  method: "DELETE",
                                });
                                setReloadTick((v) => v + 1);
                              }}
                              className="text-muted-foreground hover:text-destructive cursor-pointer"
                            >
                              <Trash2 className="size-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                )}

                {(sourceType === "TEXT" || sourceType === "HYBRID") && (
                  <div className="space-y-1.5">
                    <Label htmlFor="gen-source-text">
                      {sourceType === "HYBRID"
                        ? "Additional Study Notes / Syllabus Extract"
                        : "Study Notes, Textbook Extract, or Topic Content"}
                    </Label>
                    <textarea
                      id="gen-source-text"
                      rows={5}
                      value={sourceText}
                      onChange={(e) => setSourceText(e.target.value)}
                      placeholder="Paste lecture notes, textbook excerpts, or concepts here (minimum 30 characters)..."
                      className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      {sourceText.trim().length} characters · Questions are
                      grounded strictly in this content.
                    </p>
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="gen-subj">Subject</Label>
                    <Input
                      id="gen-subj"
                      placeholder="Operating Systems"
                      maxLength={150}
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="gen-topic">Topic</Label>
                      <span className="text-[10px] text-muted-foreground">
                        {topic.length}/300
                      </span>
                    </div>
                    <Input
                      id="gen-topic"
                      placeholder="Deadlocks & Semaphores"
                      maxLength={300}
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="gen-description">
                      Description / Syllabus Context (Optional)
                    </Label>
                    <span className="text-[10px] text-muted-foreground">
                      {description.length}/5000
                    </span>
                  </div>
                  <textarea
                    id="gen-description"
                    rows={2}
                    maxLength={5000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Detailed subtopics, learning outcomes, or syllabus context..."
                    className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>

                <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
                  <div className="space-y-1">
                    <Label htmlFor="gen-diff">Difficulty</Label>
                    <select
                      id="gen-diff"
                      value={difficulty}
                      onChange={(e) =>
                        setDifficulty(e.target.value as typeof difficulty)
                      }
                      className="h-9 w-full rounded-lg border border-input bg-card px-2 text-xs"
                    >
                      <option value="EASY">Easy</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HARD">Hard</option>
                      <option value="MIXED">Mixed</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="gen-cnt">Questions</Label>
                    <Input
                      id="gen-cnt"
                      type="number"
                      min={1}
                      max={30}
                      value={questionCount}
                      onChange={(e) => {
                        setQuestionCount(e.target.value);
                        const cnt = Number(e.target.value);
                        const mpq = Number(marksPerQuestion);
                        if (cnt > 0 && mpq > 0) {
                          setTotalMarks(String(cnt * mpq));
                        }
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="gen-mpq">Marks / Q</Label>
                    <Input
                      id="gen-mpq"
                      type="number"
                      min={1}
                      value={marksPerQuestion}
                      onChange={(e) => {
                        setMarksPerQuestion(e.target.value);
                        const cnt = Number(questionCount);
                        const mpq = Number(e.target.value);
                        if (cnt > 0 && mpq > 0) {
                          setTotalMarks(String(cnt * mpq));
                        }
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="gen-marks">Total Marks</Label>
                    <Input
                      id="gen-marks"
                      type="number"
                      min={1}
                      value={totalMarks}
                      onChange={(e) => setTotalMarks(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="gen-lang">Language</Label>
                    <Input
                      id="gen-lang"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      placeholder="English"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="gen-inst">Additional Instructions</Label>
                    <Input
                      id="gen-inst"
                      placeholder="Focus on problem-solving..."
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label>Question Types</Label>
                  <div className="flex flex-wrap gap-2">
                    {["MCQ", "MULTI_SELECT", "SHORT_ANSWER", "DESCRIPTIVE"].map(
                      (t) => {
                        const active = selectedTypes.includes(t);
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() =>
                              setSelectedTypes((prev) =>
                                active
                                  ? prev.filter((x) => x !== t)
                                  : [...prev, t]
                              )
                            }
                            className={`rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                              active
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-border text-muted-foreground"
                            }`}
                          >
                            {t}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>

                <Button
                  type="submit"
                  className="w-full"
                  disabled={!canSubmitGeneration}
                >
                  {generating ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Queuing Job...
                    </>
                  ) : (
                    <>
                      <Sparkles className="size-4" />
                      Generate Question Paper
                    </>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Generation Queue & Teacher Review */}
        <div className="min-w-0 space-y-6 lg:col-span-7">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Generated Papers</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 max-h-64 overflow-y-auto">
              {papers.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  No generated papers yet.
                </p>
              ) : (
                papers.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPaperId(p.id)}
                    className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left text-xs cursor-pointer ${
                      selectedPaper?.id === p.id
                        ? "border-primary bg-primary/5"
                        : "border-border hover:bg-secondary/50"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">
                        {p.material?.title ??
                          (p.promptConfig?.subject
                            ? `${p.promptConfig.subject}: ${p.promptConfig.topic ?? "Text Notes"}`
                            : "Text-Based Study Material")}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {new Date(p.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <Badge
                      variant={
                        p.status === "PUBLISHED" || p.status === "APPROVED"
                          ? "success"
                          : p.status === "FAILED"
                            ? "destructive"
                            : "secondary"
                      }
                    >
                      {p.status}
                    </Badge>
                  </button>
                ))
              )}
            </CardContent>
          </Card>

          {selectedPaper ? (
            <Card>
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
                <div>
                  <CardTitle className="text-base">
                    Teacher Review &amp; Approval
                  </CardTitle>
                  <CardDescription>
                    Status: {selectedPaper.status}
                    {selectedPaper.modelUsed
                      ? ` · Model: ${selectedPaper.modelUsed}`
                      : ""}
                  </CardDescription>
                </div>

                {selectedPaper.status !== "PUBLISHED" ? (
                  <div className="flex flex-wrap gap-2">
                    {selectedPaper.status === "FAILED" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyPaper}
                        onClick={() => handleRegenerate("ALL")}
                      >
                        <RefreshCw className="size-3.5" />
                        Retry Generation
                      </Button>
                    ) : null}
                    {payload ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyPaper}
                          onClick={() => handleRegenerate("ALL")}
                        >
                          <RefreshCw className="size-3.5" />
                          Regenerate All
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyPaper}
                          onClick={addManualQuestion}
                        >
                          <Plus className="size-3.5" />
                          Add Question
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyPaper}
                          onClick={() => persistDraft(draftQuestions, false)}
                        >
                          <Save className="size-3.5" />
                          Save Draft
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyPaper}
                          onClick={() => persistDraft(draftQuestions, true)}
                        >
                          <CheckCircle2 className="size-3.5" />
                          Approve Paper
                        </Button>
                        <Button
                          size="sm"
                          disabled={
                            busyPaper || selectedPaper.status !== "APPROVED"
                          }
                          onClick={() => {
                            setPubTitle(payload.title);
                            setPublishOpen(true);
                          }}
                        >
                          <Send className="size-3.5" />
                          Publish Exam
                        </Button>
                      </>
                    ) : null}
                  </div>
                ) : null}
              </CardHeader>

              <CardContent className="space-y-4">
                {reviewMsg ? (
                  <p className="rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs font-medium">
                    {reviewMsg}
                  </p>
                ) : null}

                {selectedPaper.status === "QUEUED" ||
                selectedPaper.status === "PROCESSING" ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin text-primary" />
                    BullMQ worker is generating questions with Gemini...
                  </div>
                ) : selectedPaper.status === "FAILED" ? (
                  <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                    {selectedPaper.errorMessage ?? "Generation failed."}
                  </div>
                ) : payload ? (
                  <div className="space-y-4">
                    {draftQuestions.map((q, idx) => {
                      const isLocked = selectedPaper.status === "PUBLISHED";
                      return (
                        <div
                          key={q.id ?? idx}
                          className="rounded-xl border border-border p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-primary">
                                Q{idx + 1}
                              </span>
                              <select
                                aria-label={`Question ${idx + 1} type`}
                                value={q.type}
                                disabled={isLocked}
                                onChange={(e) => {
                                  const nextType = e.target
                                    .value as GeneratedQuestion["type"];
                                  updateQuestionField(idx, (cur) => {
                                    const isObj =
                                      nextType === "MCQ" ||
                                      nextType === "MULTI_SELECT";
                                    return {
                                      ...cur,
                                      type: nextType,
                                      options: isObj
                                        ? cur.options?.length
                                          ? cur.options
                                          : [
                                              { label: "A", text: "Option A", isCorrect: true },
                                              { label: "B", text: "Option B", isCorrect: false },
                                              { label: "C", text: "Option C", isCorrect: false },
                                              { label: "D", text: "Option D", isCorrect: false },
                                            ]
                                        : undefined,
                                      rubric: !isObj
                                        ? cur.rubric ?? {
                                            criteria: [
                                              {
                                                name: "Core concept accuracy",
                                                marks: cur.maxMarks,
                                              },
                                            ],
                                            sampleAnswer: "",
                                          }
                                        : undefined,
                                    };
                                  });
                                }}
                                className="h-7 rounded-md border border-input bg-card px-2 text-xs"
                              >
                                <option value="MCQ">MCQ</option>
                                <option value="MULTI_SELECT">MULTI_SELECT</option>
                                <option value="SHORT_ANSWER">SHORT_ANSWER</option>
                                <option value="DESCRIPTIVE">DESCRIPTIVE</option>
                              </select>
                              <Input
                                type="number"
                                className="h-7 w-20 font-mono text-xs"
                                value={q.maxMarks}
                                disabled={isLocked}
                                onChange={(e) =>
                                  updateQuestionField(idx, (cur) => ({
                                    ...cur,
                                    maxMarks: Number(e.target.value) || 1,
                                  }))
                                }
                                aria-label={`Marks for question ${idx + 1}`}
                              />
                            </div>

                            {!isLocked ? (
                              <div className="flex items-center gap-1">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={busyPaper}
                                  onClick={() => handleRegenerate("SINGLE", idx)}
                                >
                                  <RefreshCw className="size-3.5" />
                                  Regenerate
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={
                                    busyPaper || draftQuestions.length <= 1
                                  }
                                  onClick={() =>
                                    setDraftQuestions((prev) =>
                                      prev.filter((_, i) => i !== idx)
                                    )
                                  }
                                  className="text-destructive"
                                  aria-label={`Delete question ${idx + 1}`}
                                >
                                  <Trash2 className="size-3.5" />
                                </Button>
                              </div>
                            ) : null}
                          </div>

                          <textarea
                            rows={2}
                            disabled={isLocked}
                            value={q.prompt}
                            onChange={(e) =>
                              updateQuestionField(idx, (cur) => ({
                                ...cur,
                                prompt: e.target.value,
                              }))
                            }
                            aria-label={`Prompt for question ${idx + 1}`}
                            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          />

                          {q.options?.length ? (
                            <div className="grid gap-2 sm:grid-cols-2">
                              {q.options.map((opt, optIdx) => (
                                <div
                                  key={opt.label}
                                  className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs ${
                                    opt.isCorrect
                                      ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/40"
                                      : "border-border"
                                  }`}
                                >
                                  <input
                                    type={
                                      q.type === "MCQ" ? "radio" : "checkbox"
                                    }
                                    name={`correct-q-${idx}`}
                                    checked={opt.isCorrect}
                                    disabled={isLocked}
                                    aria-label={`Mark option ${opt.label} correct for question ${idx + 1}`}
                                    onChange={() =>
                                      updateQuestionField(idx, (cur) => ({
                                        ...cur,
                                        options: (cur.options ?? []).map(
                                          (o, oi) =>
                                            q.type === "MCQ"
                                              ? {
                                                  ...o,
                                                  isCorrect: oi === optIdx,
                                                }
                                              : oi === optIdx
                                                ? {
                                                    ...o,
                                                    isCorrect: !o.isCorrect,
                                                  }
                                                : o
                                        ),
                                      }))
                                    }
                                  />
                                  <span className="font-mono font-semibold">
                                    {opt.label}.
                                  </span>
                                  <input
                                    type="text"
                                    disabled={isLocked}
                                    value={opt.text}
                                    onChange={(e) =>
                                      updateQuestionField(idx, (cur) => ({
                                        ...cur,
                                        options: (cur.options ?? []).map(
                                          (o, oi) =>
                                            oi === optIdx
                                              ? { ...o, text: e.target.value }
                                              : o
                                        ),
                                      }))
                                    }
                                    aria-label={`Option ${opt.label} text`}
                                    className="w-full bg-transparent text-xs text-foreground focus:outline-none"
                                  />
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>

      {/* Publish Dialog */}
      <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publish Approved Question Paper</DialogTitle>
            <DialogDescription>
              Creates a live examination immediately available to students.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handlePublish} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="pub-code">Course Code</Label>
              <Input
                id="pub-code"
                value={pubCode}
                onChange={(e) => setPubCode(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pub-title">Examination Title</Label>
              <Input
                id="pub-title"
                value={pubTitle}
                onChange={(e) => setPubTitle(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pub-dur">Duration (Minutes)</Label>
              <Input
                id="pub-dur"
                type="number"
                min={5}
                value={pubDuration}
                onChange={(e) => setPubDuration(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPublishOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busyPaper}>
                Publish Examination
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
