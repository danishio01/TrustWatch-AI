"use client";

import * as React from "react";
import type { Socket } from "socket.io-client";
import {
  useRealtimeSocket,
  type RealtimeConnectionState,
} from "@/lib/socket/use-realtime-socket";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudCheck,
  CloudOff,
  Loader2,
  Send,
} from "lucide-react";
import Link from "next/link";
import { BrandLogo } from "@/components/shared/brand-logo";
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
import { useProctoringEngine } from "@/features/proctoring/hooks/use-proctoring-engine";
import { ProctoringConsentGate } from "@/features/proctoring/components/proctoring-consent-gate";
import { ProctoringMonitorWidget } from "@/features/proctoring/components/proctoring-monitor-widget";

interface RunnerOption {
  id: string;
  label: string;
  text: string;
  order: number;
}

interface RunnerQuestion {
  id: string;
  type: "MCQ" | "MULTI_SELECT" | "SHORT_ANSWER" | "DESCRIPTIVE";
  prompt: string;
  maxMarks: number;
  difficulty: string;
  order: number;
  options: RunnerOption[];
}

interface AnswerState {
  selectedOptionId: string | null;
  selectedOptionIds: string[];
  textResponse: string;
}

interface AttemptPayload {
  attempt: {
    id: string;
    status: string;
    startedAt: string;
    expiresAt: string;
    serverNow: string;
  };
  exam: {
    id: string;
    code: string;
    title: string;
    instructions: string | null;
    durationMinutes: number;
    totalMarks: number;
    questions: RunnerQuestion[];
  };
  answers: {
    questionId: string;
    selectedOptionId: string | null;
    selectedOptionIds: string[];
    textResponse: string | null;
  }[];
}

function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function isAnswered(ans?: AnswerState): boolean {
  if (!ans) return false;
  return Boolean(
    ans.selectedOptionId ||
    ans.selectedOptionIds.length > 0 ||
    ans.textResponse.trim().length > 0
  );
}

export function StudentExamRunner({ examId }: { examId: string }) {
  const [payload, setPayload] = React.useState<AttemptPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const [currentIndex, setCurrentIndex] = React.useState(0);
  const [answers, setAnswers] = React.useState<Record<string, AnswerState>>({});
  const [saveStatus, setSaveStatus] = React.useState<
    "saved" | "saving" | "offline"
  >("saved");
  const [remainingSeconds, setRemainingSeconds] = React.useState<number | null>(
    null
  );
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [submittedInfo, setSubmittedInfo] = React.useState<{
    status: string;
    submittedAt: string | null;
  } | null>(null);
  const [proctoringReady, setProctoringReady] = React.useState(false);
  const [proctorWarning, setProctorWarning] = React.useState<string | null>(
    null
  );
  const [pausedReason, setPausedReason] = React.useState<string | null>(null);
  const socketRef = React.useRef<Socket | null>(null);

  const forwardIncident = React.useCallback(
    async (evt: import("@/features/proctoring/types").ProctoringIncidentEvent) => {
      const sock = socketRef.current;
      if (sock?.connected) {
        sock.emit(
          "incident:submit",
          evt,
          (ack?: { ok: boolean }) => {
            if (!ack?.ok) {
              void fetch("/api/proctoring/events", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(evt),
              });
            }
          }
        );
        return;
      }

      await fetch("/api/proctoring/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(evt),
      }).catch(() => { });
    },
    []
  );

  const forwardCameraStatus = React.useCallback(
    (cameraStatus: string, detail?: string) => {
      const sock = socketRef.current;
      if (sock?.connected) {
        sock.emit("proctoring:camera-status", { status: cameraStatus, detail });
      }
    },
    []
  );

  const proctoring = useProctoringEngine({
    attemptId: payload?.attempt.id ?? examId,
    enabled: Boolean(payload && proctoringReady && !submittedInfo),
    onIncident: forwardIncident,
    onCameraStatusChange: forwardCameraStatus,
  });
  const { stopEngine } = proctoring;

  // Connect Socket.IO for live proctoring telemetry & teacher interventions
  const onSocketReady = React.useCallback(
    (socket: Socket) => {
      socketRef.current = socket;
      socket.on(
        "intervention:received",
        (data: {
          intervention: { action: string; reason: string };
          attemptStatus: string;
        }) => {
          const { action, reason } = data.intervention;
          if (action === "WARN") {
            setProctorWarning(reason);
          } else if (action === "PAUSE") {
            setPausedReason(reason);
          } else if (action === "RESUME") {
            setPausedReason(null);
          } else if (action === "FORCE_SUBMIT") {
            stopEngine();
            setSubmittedInfo({
              status: "FORCE_SUBMITTED",
              submittedAt: new Date().toISOString(),
            });
          }
        }
      );
    },
    [stopEngine]
  );

  const onConnectSync = React.useCallback(() => {
    // Reconcile persisted attempt status & interventions on connect/reconnect
    fetch(`/api/student/exams/${examId}/attempt`, { method: "POST" })
      .then(async (r) => {
        if (!r.ok) return null;
        return (await r.json()) as {
          attempt?: {
            status?: string;
            latestIntervention?: { action: string; reason: string } | null;
          };
        };
      })
      .then((sync) => {
        if (!sync?.attempt) return;
        if (sync.attempt.status === "PAUSED") {
          setPausedReason(
            sync.attempt.latestIntervention?.reason ??
            "Examination paused by proctor."
          );
        } else if (sync.attempt.status === "IN_PROGRESS") {
          setPausedReason(null);
        } else if (sync.attempt.status === "FORCE_SUBMITTED") {
          stopEngine();
          setSubmittedInfo({
            status: "FORCE_SUBMITTED",
            submittedAt: new Date().toISOString(),
          });
        }
        if (sync.attempt.latestIntervention?.action === "WARN") {
          setProctorWarning(sync.attempt.latestIntervention.reason);
        }
      })
      .catch(() => { });
  }, [examId, stopEngine]);

  const { connectionState, isConnected: socketConnected } = useRealtimeSocket({
    enabled: Boolean(payload?.attempt.id && !submittedInfo),
    examId,
    attemptId: payload?.attempt.id,
    onSocketReady,
    onConnectSync,
  });

  const connectionBadgeLabel: Record<RealtimeConnectionState, string> = {
    CONNECTING: "Connecting",
    CONNECTED: "Live Sync",
    RECONNECTING: "Reconnecting",
    DISCONNECTED: "Disconnected",
    CONNECTION_FAILED: "Conn Failed",
    AUTHENTICATION_FAILED: "Auth Failed",
  };

  const storageKey = `trustwatch_draft_${examId}`;

  const [reloadTick, setReloadTick] = React.useState(0);

  const loadAttempt = () => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  };

  React.useEffect(() => {
    let active = true;
    const controller = new AbortController();
    fetch(`/api/student/exams/${examId}/attempt`, {
      method: "POST",
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = (await res.json()) as AttemptPayload & { error?: string };
        if (!res.ok) {
          throw new Error(data.error ?? "Unable to start examination.");
        }

        const initial: Record<string, AnswerState> = {};
        for (const a of data.answers) {
          initial[a.questionId] = {
            selectedOptionId: a.selectedOptionId ?? null,
            selectedOptionIds: a.selectedOptionIds ?? [],
            textResponse: a.textResponse ?? "",
          };
        }

        try {
          const cached = localStorage.getItem(storageKey);
          if (cached) {
            const parsed = JSON.parse(cached) as Record<string, AnswerState>;
            for (const [qId, val] of Object.entries(parsed)) {
              if (!initial[qId]) {
                initial[qId] = val;
              }
            }
          }
        } catch {
          // Ignore storage errors
        }

        const offsetMs =
          Date.now() - new Date(data.attempt.serverNow).getTime();
        const expiresMs = new Date(data.attempt.expiresAt).getTime() + offsetMs;
        if (active) {
          setRemainingSeconds(
            Math.max(0, Math.floor((expiresMs - Date.now()) / 1000))
          );
          setLoadError(null);
          setAnswers(initial);
          setPayload(data);
          if (data.attempt.status === "PAUSED") {
            setPausedReason("Examination is currently paused by your proctor.");
          }
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (active) {
          setLoadError(
            err instanceof Error ? err.message : "Unable to load examination."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [examId, storageKey, reloadTick]);

  const persistAnswer = React.useCallback(
    async (questionId: string, state: AnswerState) => {
      setSaveStatus("saving");
      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify({ ...answers, [questionId]: state })
        );
      } catch {
        // Ignore storage quota
      }

      try {
        const res = await fetch(`/api/student/exams/${examId}/answers`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            questionId,
            selectedOptionId: state.selectedOptionId,
            selectedOptionIds: state.selectedOptionIds,
            textResponse: state.textResponse,
          }),
        });
        if (!res.ok) throw new Error("Save failed");
        setSaveStatus("saved");
      } catch {
        setSaveStatus("offline");
      }
    },
    [answers, examId, storageKey]
  );

  // Debounced autosave
  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const updateAnswer = (questionId: string, next: AnswerState) => {
    setAnswers((prev) => ({ ...prev, [questionId]: next }));
    setSaveStatus("saving");
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      persistAnswer(questionId, next);
    }, 900);
  };

  const handleSubmit = React.useCallback(
    async (autoSubmitted = false) => {
      if (submitting || submittedInfo) return;
      setSubmitting(true);
      try {
        // Flush current question answer before submit
        const currentQ = payload?.exam.questions[currentIndex];
        if (currentQ && answers[currentQ.id]) {
          await persistAnswer(currentQ.id, answers[currentQ.id]);
        }

        const res = await fetch(`/api/student/exams/${examId}/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ autoSubmitted }),
        });
        const data = (await res.json()) as {
          status?: string;
          submittedAt?: string | null;
          error?: string;
        };
        if (res.ok) {
          try {
            localStorage.removeItem(storageKey);
          } catch {
            // ignore
          }
          stopEngine();
          setSubmittedInfo({
            status: data.status ?? "SUBMITTED",
            submittedAt: data.submittedAt ?? new Date().toISOString(),
          });
          setConfirmOpen(false);
        }
      } finally {
        setSubmitting(false);
      }
    },
    [
      answers,
      currentIndex,
      examId,
      payload?.exam.questions,
      persistAnswer,
      stopEngine,
      storageKey,
      submittedInfo,
      submitting,
    ]
  );

  // Countdown timer + auto-submit (suspended while paused by proctor)
  React.useEffect(() => {
    if (remainingSeconds === null || submittedInfo || pausedReason) return;
    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          clearInterval(timer);
          void handleSubmit(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [remainingSeconds, submittedInfo, pausedReason, handleSubmit]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl p-6">
        <TableSkeleton rows={5} />
      </div>
    );
  }

  if (loadError || !payload) {
    return (
      <div className="mx-auto max-w-2xl p-6 space-y-4">
        <ErrorState
          title="Cannot open examination"
          description={loadError ?? "Examination unavailable."}
          onRetry={loadAttempt}
        />
        <Button variant="outline" asChild>
          <Link href="/student/exams">Back to Examinations</Link>
        </Button>
      </div>
    );
  }

  if (submittedInfo) {
    return (
      <div className="mx-auto max-w-xl p-6 pt-16">
        <Card className="text-center shadow-sm">
          <CardHeader>
            <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="size-6" />
            </div>
            <CardTitle className="text-xl">Examination Submitted</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Your responses for{" "}
              <strong className="text-foreground">
                {payload.exam.code}: {payload.exam.title}
              </strong>{" "}
              have been recorded securely.
            </p>
            <div className="rounded-lg border border-border bg-secondary/40 p-3 text-xs font-mono">
              Status: {submittedInfo.status} ·{" "}
              {submittedInfo.submittedAt
                ? new Date(submittedInfo.submittedAt).toLocaleString()
                : ""}
            </div>
            <Button asChild className="w-full">
              <Link href="/student/history">View Examination History</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!proctoringReady) {
    return (
      <ProctoringConsentGate
        examCode={payload.exam.code}
        examTitle={payload.exam.title}
        status={proctoring.status}
        statusMessage={proctoring.statusMessage}
        error={proctoring.error}
        lastFrame={proctoring.lastFrame}
        attachVideoRef={proctoring.attachVideoRef}
        onStartCamera={proctoring.startEngine}
        onCalibrateAndBegin={() => {
          proctoring.calibrateBaseline();
          void proctoring.enterFullscreen();
          setProctoringReady(true);
        }}
      />
    );
  }

  const questions = payload.exam.questions;
  const currentQ = questions[currentIndex];
  const currentAns: AnswerState = answers[currentQ.id] ?? {
    selectedOptionId: null,
    selectedOptionIds: [],
    textResponse: "",
  };
  const answeredCount = questions.filter((q) =>
    isAnswered(answers[q.id])
  ).length;
  const lowTime = (remainingSeconds ?? 999) <= 300;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Distraction-free Top Bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-card px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo href="/student" size="sm" />
            <div className="hidden h-5 w-px bg-border sm:block" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">
                {payload.exam.code}: {payload.exam.title}
              </p>
              <p className="text-xs text-muted-foreground">
                {answeredCount} of {questions.length} answered
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              {saveStatus === "saving" ? (
                <>
                  <Loader2 className="size-3.5 animate-spin text-primary" />
                  Saving...
                </>
              ) : saveStatus === "offline" ? (
                <>
                  <CloudOff className="size-3.5 text-amber-600" />
                  Saved locally
                </>
              ) : (
                <>
                  <CloudCheck className="size-3.5 text-emerald-600" />
                  Saved
                </>
              )}
            </span>

            <Badge
              variant={
                socketConnected
                  ? "success"
                  : connectionState === "CONNECTION_FAILED" ||
                    connectionState === "AUTHENTICATION_FAILED"
                    ? "destructive"
                    : "warning"
              }
              className="hidden sm:inline-flex text-[10px]"
            >
              {connectionBadgeLabel[connectionState]}
            </Badge>

            <Badge
              variant={lowTime ? "destructive" : "secondary"}
              className="gap-1.5 px-3 py-1 font-mono text-xs"
            >
              <Clock className="size-3.5" />
              {formatClock(remainingSeconds ?? 0)}
            </Badge>

            <Button
              size="sm"
              disabled={Boolean(pausedReason) || submitting}
              onClick={() => setConfirmOpen(true)}
            >
              <Send className="size-3.5" />
              Submit
            </Button>
          </div>
        </div>
      </header>

      {/* Main Workspace + Palette */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 gap-6 p-4 sm:p-6 lg:grid-cols-12">
        {proctorWarning ? (
          <div className="lg:col-span-12 flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
            <span className="flex items-center gap-2">
              <AlertTriangle className="size-4 shrink-0" />
              <span>
                <strong>Proctor Warning:</strong> {proctorWarning}
              </span>
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setProctorWarning(null)}
            >
              Dismiss
            </Button>
          </div>
        ) : null}

        {pausedReason ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs">
            <Card className="max-w-md text-center shadow-xl">
              <CardHeader>
                <CardTitle className="text-lg">
                  Examination Paused by Proctor
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">{pausedReason}</p>
                <p className="text-xs text-muted-foreground">
                  Please wait while the faculty proctor reviews your session.
                </p>
              </CardContent>
            </Card>
          </div>
        ) : null}

        <div className="space-y-4 lg:col-span-8">
          <Card>
            <CardHeader className="flex-row items-center justify-between gap-4 space-y-0 border-b border-border pb-4">
              <div className="flex items-center gap-2">
                <Badge variant="default" className="font-mono">
                  Question {currentIndex + 1} / {questions.length}
                </Badge>
                <Badge variant="secondary">{currentQ.type}</Badge>
              </div>
              <span className="font-mono text-xs font-semibold text-muted-foreground">
                {currentQ.maxMarks} marks
              </span>
            </CardHeader>

            <CardContent className="space-y-5 pt-5">
              <p className="text-base font-medium leading-relaxed text-foreground">
                {currentQ.prompt}
              </p>

              {currentQ.type === "MCQ" ? (
                <div className="space-y-2.5">
                  {currentQ.options.map((opt) => {
                    const selected = currentAns.selectedOptionId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateAnswer(currentQ.id, {
                            ...currentAns,
                            selectedOptionId: opt.id,
                          })
                        }
                        className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left text-sm transition-colors cursor-pointer ${selected
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border bg-card text-foreground hover:bg-secondary/60"
                          }`}
                      >
                        <span
                          className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-semibold ${selected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border text-muted-foreground"
                            }`}
                        >
                          {opt.label}
                        </span>
                        <span>{opt.text}</span>
                      </button>
                    );
                  })}
                </div>
              ) : currentQ.type === "MULTI_SELECT" ? (
                <div className="space-y-2.5">
                  <p className="text-xs text-muted-foreground">
                    Select all applicable options.
                  </p>
                  {currentQ.options.map((opt) => {
                    const checked = currentAns.selectedOptionIds.includes(
                      opt.id
                    );
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          const nextIds = checked
                            ? currentAns.selectedOptionIds.filter(
                              (id) => id !== opt.id
                            )
                            : [...currentAns.selectedOptionIds, opt.id];
                          updateAnswer(currentQ.id, {
                            ...currentAns,
                            selectedOptionIds: nextIds,
                          });
                        }}
                        className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left text-sm transition-colors cursor-pointer ${checked
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border bg-card text-foreground hover:bg-secondary/60"
                          }`}
                      >
                        <span
                          className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-semibold ${checked
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border text-muted-foreground"
                            }`}
                        >
                          {opt.label}
                        </span>
                        <span>{opt.text}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2">
                  <textarea
                    rows={currentQ.type === "SHORT_ANSWER" ? 4 : 9}
                    placeholder="Type your response here..."
                    value={currentAns.textResponse}
                    onChange={(e) =>
                      updateAnswer(currentQ.id, {
                        ...currentAns,
                        textResponse: e.target.value,
                      })
                    }
                    className="w-full rounded-xl border border-input bg-card p-3.5 text-sm leading-relaxed text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <p className="text-xs text-muted-foreground">
                    Responses are automatically saved as you type.
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <Button
                  variant="outline"
                  disabled={currentIndex === 0}
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                >
                  <ChevronLeft className="size-4" />
                  Previous
                </Button>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    onClick={() => persistAnswer(currentQ.id, currentAns)}
                  >
                    Save Answer
                  </Button>
                  {currentIndex < questions.length - 1 ? (
                    <Button
                      onClick={() => {
                        persistAnswer(currentQ.id, currentAns);
                        setCurrentIndex((i) =>
                          Math.min(questions.length - 1, i + 1)
                        );
                      }}
                    >
                      Save &amp; Next
                      <ChevronRight className="size-4" />
                    </Button>
                  ) : (
                    <Button onClick={() => setConfirmOpen(true)}>
                      Review &amp; Submit
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Question Palette & AI Proctoring PiP */}
        <aside className="space-y-4 lg:col-span-4">
          <ProctoringMonitorWidget
            status={proctoring.status}
            statusMessage={proctoring.statusMessage}
            lastFrame={proctoring.lastFrame}
            events={proctoring.events}
            attachVideoRef={proctoring.attachVideoRef}
            onSimulateEvent={proctoring.simulateEvent}
          />
          <Card className="sticky top-20">
            <CardHeader>
              <CardTitle className="text-sm">Question Palette</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-5 gap-2">
                {questions.map((q, idx) => {
                  const answered = isAnswered(answers[q.id]);
                  const active = idx === currentIndex;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setCurrentIndex(idx)}
                      className={`h-10 rounded-lg border font-mono text-xs font-semibold transition-colors cursor-pointer ${active
                        ? "border-primary ring-2 ring-primary/30 bg-primary text-primary-foreground"
                        : answered
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "border-border bg-card text-muted-foreground hover:text-foreground"
                        }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-3 rounded-sm bg-emerald-500/20 border border-emerald-400" />
                  Answered ({answeredCount})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-3 rounded-sm border border-border bg-card" />
                  Unanswered ({questions.length - answeredCount})
                </span>
              </div>
            </CardContent>
          </Card>
        </aside>
      </main>

      {/* Submit Confirmation Dialog */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit Examination?</DialogTitle>
            <DialogDescription>
              You have answered {answeredCount} of {questions.length} questions.
              Once submitted, you cannot modify your responses.
            </DialogDescription>
          </DialogHeader>
          {answeredCount < questions.length ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                {questions.length - answeredCount} question(s) are still
                unanswered.
              </span>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Continue Exam
            </Button>
            <Button disabled={submitting} onClick={() => handleSubmit(false)}>
              {submitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Submitting...
                </>
              ) : (
                "Confirm Submit"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
