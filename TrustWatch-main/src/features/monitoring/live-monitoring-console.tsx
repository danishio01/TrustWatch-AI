"use client";

import * as React from "react";
import Link from "next/link";
import type { Socket } from "socket.io-client";
import {
  useRealtimeSocket,
  type RealtimeConnectionState,
} from "@/lib/socket/use-realtime-socket";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  PauseCircle,
  PlayCircle,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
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

type RiskTier = "NORMAL" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

interface ExamOption {
  id: string;
  code: string;
  title: string;
  status: string;
}

interface ProctoringEventRow {
  id: string;
  clientEventId: string | null;
  type: string;
  severity: string;
  durationMs: number | null;
  confidence: number | null;
  metadata: Record<string, unknown>;
  occurredAt: string;
  serverReceivedAt: string;
}

interface InterventionRow {
  id: string;
  action: "WARN" | "PAUSE" | "RESUME" | "FORCE_SUBMIT";
  reason: string;
  createdAt: string;
}

interface AttemptMonitorRow {
  id: string;
  status: string;
  riskLevel: RiskTier;
  student: {
    id: string;
    name: string;
    email: string;
    studentProfile: { usn: string } | null;
  };
  suspicionScore: {
    score: number;
    riskLevel: RiskTier;
    eventCount: number;
    algorithmVersion: string;
    calculationDetails: Record<string, unknown>;
    lastEventAt: string | null;
  } | null;
  proctoringEvents: ProctoringEventRow[];
  interventions: InterventionRow[];
}

function tierBadgeVariant(tier: RiskTier) {
  switch (tier) {
    case "CRITICAL":
    case "HIGH":
      return "destructive" as const;
    case "MEDIUM":
      return "warning" as const;
    case "LOW":
      return "secondary" as const;
    default:
      return "success" as const;
  }
}

export function LiveMonitoringConsole() {
  const [exams, setExams] = React.useState<ExamOption[]>([]);
  const [selectedExamId, setSelectedExamId] = React.useState<string>("");
  const [examStatus, setExamStatus] = React.useState<string>("");
  const [attempts, setAttempts] = React.useState<AttemptMonitorRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [cameraStatuses, setCameraStatuses] = React.useState<
    Record<string, { status: string; detail?: string }>
  >({});
  const [tierFilter, setTierFilter] = React.useState<"ALL" | RiskTier>("ALL");
  const [sortBy, setSortBy] = React.useState<"score" | "events" | "name">(
    "score"
  );
  const [selectedAttemptId, setSelectedAttemptId] = React.useState<
    string | null
  >(null);

  // Intervention UI state
  const [reason, setReason] = React.useState("");
  const [intervening, setIntervening] = React.useState(false);
  const [interventionFeedback, setInterventionFeedback] = React.useState<
    string | null
  >(null);
  const [terminateConfirmOpen, setTerminateConfirmOpen] = React.useState(false);
  const [reloadTick, setReloadTick] = React.useState(0);

  // 1. Load teacher's exams
  React.useEffect(() => {
    let active = true;
    fetch("/api/teacher/exams")
      .then(async (res) => {
        const data = (await res.json()) as {
          exams?: ExamOption[];
          error?: string;
        };
        if (!res.ok) throw new Error(data.error ?? "Unable to load exams.");
        const list = data.exams ?? [];
        if (active) {
          setExams(list);
          if (list.length > 0) {
            const preferred =
              list.find(
                (e) => e.status === "PUBLISHED" || e.status === "IN_PROGRESS"
              ) ?? list[0];
            setSelectedExamId(preferred.id);
          } else {
            setLoading(false);
          }
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Unable to load exams."
          );
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // 2. Load monitoring snapshot for selected exam
  React.useEffect(() => {
    if (!selectedExamId) return;
    let active = true;
    fetch(`/api/teacher/exams/${selectedExamId}/monitoring`)
      .then(async (res) => {
        const data = (await res.json()) as {
          exam?: { status: string };
          attempts?: AttemptMonitorRow[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error ?? "Unable to load monitoring data.");
        }
        if (active) {
          setError(null);
          setExamStatus(data.exam?.status ?? "");
          setAttempts(data.attempts ?? []);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Unable to load monitoring."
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

  // 3. Connect Socket.IO for live updates with 6-state lifecycle & missed-event recovery
  const onSocketReady = React.useCallback((socket: Socket) => {
    socket.on(
      "monitoring:attempt-started",
      (payload: { attempt: AttemptMonitorRow }) => {
        setAttempts((prev) => {
          if (prev.some((a) => a.id === payload.attempt.id)) return prev;
          return [payload.attempt, ...prev];
        });
      }
    );

    socket.on(
      "monitoring:attempt-updated",
      (payload: { attemptId: string; attemptStatus: string }) => {
        setAttempts((prev) =>
          prev.map((att) =>
            att.id === payload.attemptId
              ? { ...att, status: payload.attemptStatus }
              : att
          )
        );
      }
    );

    socket.on(
      "monitoring:camera-status",
      (payload: {
        attemptId: string;
        cameraStatus: string;
        detail?: string;
      }) => {
        setCameraStatuses((prev) => ({
          ...prev,
          [payload.attemptId]: {
            status: payload.cameraStatus,
            detail: payload.detail,
          },
        }));
      }
    );

    socket.on(
      "monitoring:incident",
      (payload: {
        attemptId: string;
        attemptSummary?: {
          id: string;
          status: string;
          riskLevel: RiskTier;
          student: AttemptMonitorRow["student"];
        };
        event: ProctoringEventRow;
        suspicionScore: AttemptMonitorRow["suspicionScore"];
      }) => {
        setAttempts((prev) => {
          const exists = prev.some((att) => att.id === payload.attemptId);
          if (exists) {
            return prev.map((att) =>
              att.id === payload.attemptId
                ? {
                    ...att,
                    riskLevel:
                      payload.suspicionScore?.riskLevel ?? att.riskLevel,
                    suspicionScore: payload.suspicionScore,
                    proctoringEvents: [
                      payload.event,
                      ...att.proctoringEvents.filter(
                        (e) => e.id !== payload.event.id
                      ),
                    ].slice(0, 30),
                  }
                : att
            );
          }
          if (!payload.attemptSummary) return prev;
          const createdRow: AttemptMonitorRow = {
            id: payload.attemptSummary.id,
            status: payload.attemptSummary.status,
            riskLevel:
              payload.suspicionScore?.riskLevel ??
              payload.attemptSummary.riskLevel,
            student: payload.attemptSummary.student,
            suspicionScore: payload.suspicionScore,
            proctoringEvents: [payload.event],
            interventions: [],
          };
          return [createdRow, ...prev];
        });
      }
    );

    socket.on(
      "monitoring:intervention",
      (payload: {
        attemptId: string;
        intervention: InterventionRow;
        attemptStatus: string;
      }) => {
        setAttempts((prev) =>
          prev.map((att) =>
            att.id === payload.attemptId
              ? {
                  ...att,
                  status: payload.attemptStatus,
                  interventions: [
                    payload.intervention,
                    ...att.interventions,
                  ].slice(0, 15),
                }
              : att
          )
        );
      }
    );
  }, []);

  const onConnectSync = React.useCallback(() => {
    if (!selectedExamId) return;
    // Recover any incidents/attempts missed while disconnected
    fetch(`/api/teacher/exams/${selectedExamId}/monitoring`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { attempts?: AttemptMonitorRow[] } | null) => {
        if (data?.attempts) {
          setAttempts(data.attempts);
        }
      })
      .catch(() => {});
  }, [selectedExamId]);

  const { connectionState, connectionError } = useRealtimeSocket({
    enabled: Boolean(selectedExamId),
    examId: selectedExamId,
    onSocketReady,
    onConnectSync,
  });

  const connectionBadgeLabel: Record<RealtimeConnectionState, string> = {
    CONNECTING: "Connecting...",
    CONNECTED: "Socket.IO Live",
    RECONNECTING: "Reconnecting...",
    DISCONNECTED: "Disconnected",
    CONNECTION_FAILED: "Connection Failed",
    AUTHENTICATION_FAILED: "Auth Failed",
  };

  const sendIntervention = async (
    attemptId: string,
    action: "WARN" | "PAUSE" | "RESUME" | "FORCE_SUBMIT"
  ) => {
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setInterventionFeedback("Enter a brief reason (min 3 characters).");
      return;
    }

    setIntervening(true);
    setInterventionFeedback(null);
    try {
      const idempotencyKey = `${attemptId}-${action}-${Math.floor(Date.now() / 5000)}`;
      const res = await fetch(
        `/api/teacher/exams/${selectedExamId}/interventions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            attemptId,
            action,
            reason: trimmed,
            idempotencyKey,
          }),
        }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setInterventionFeedback(data.error ?? "Intervention failed.");
      } else {
        setInterventionFeedback(`Intervention ${action} recorded and sent.`);
        setReason("");
        setTerminateConfirmOpen(false);
        setReloadTick((t) => t + 1);
      }
    } catch {
      setInterventionFeedback("Network error sending intervention.");
    } finally {
      setIntervening(false);
    }
  };

  const filteredSorted = React.useMemo(() => {
    const list = attempts.filter((a) => {
      const tier = a.suspicionScore?.riskLevel ?? a.riskLevel;
      return tierFilter === "ALL" || tier === tierFilter;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "events") {
        return (
          (b.suspicionScore?.eventCount ?? 0) -
          (a.suspicionScore?.eventCount ?? 0)
        );
      }
      if (sortBy === "name") {
        return a.student.name.localeCompare(b.student.name);
      }
      return (b.suspicionScore?.score ?? 0) - (a.suspicionScore?.score ?? 0);
    });
  }, [attempts, tierFilter, sortBy]);

  const selectedAttempt =
    attempts.find((a) => a.id === selectedAttemptId) ??
    filteredSorted[0] ??
    null;

  const activeCount = attempts.filter(
    (a) => a.status === "IN_PROGRESS" || a.status === "PAUSED"
  ).length;
  const withIncidentsCount = attempts.filter(
    (a) => (a.suspicionScore?.eventCount ?? 0) > 0
  ).length;
  const highPriorityCount = attempts.filter((a) => {
    const tier = a.suspicionScore?.riskLevel ?? a.riskLevel;
    return tier === "HIGH" || tier === "CRITICAL";
  }).length;

  const latestIncidents = React.useMemo(() => {
    return attempts
      .flatMap((att) =>
        att.proctoringEvents.map((evt) => ({
          ...evt,
          studentName: att.student.name,
          attemptId: att.id,
        }))
      )
      .sort(
        (a, b) =>
          new Date(b.serverReceivedAt).getTime() -
          new Date(a.serverReceivedAt).getTime()
      )
      .slice(0, 12);
  }, [attempts]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Live Proctoring Monitor"
        description="Real-time suspicion leaderboard, incident inspection, and authorized teacher interventions."
        badge={connectionBadgeLabel[connectionState]}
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
                  setSelectedAttemptId(null);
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
              onClick={() => setReloadTick((t) => t + 1)}
            >
              <RefreshCw className="size-3.5" />
              Refresh
            </Button>
          </div>
        }
      />

      {loading ? (
        <TableSkeleton rows={4} />
      ) : error ? (
        <ErrorState
          description={error}
          onRetry={() => setReloadTick((t) => t + 1)}
        />
      ) : exams.length === 0 ? (
        <EmptyState
          icon={Radio}
          title="No examinations found"
          description="Create and publish an examination to monitor live student attempts."
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Exam Status"
              value={examStatus || "—"}
              subtitle={
                connectionState === "CONNECTED"
                  ? "Realtime stream connected"
                  : connectionError
                    ? connectionError
                    : "Snapshot mode"
              }
              icon={Radio}
            />
            <StatCard
              title="Active Attempts"
              value={String(activeCount)}
              subtitle={`${attempts.length} total attempts`}
              icon={Users}
            />
            <StatCard
              title="With Incidents"
              value={String(withIncidentsCount)}
              subtitle="Candidates with logged events"
              icon={Activity}
              tone="warning"
            />
            <StatCard
              title="High / Critical"
              value={String(highPriorityCount)}
              subtitle="Investigation priority only"
              icon={ShieldAlert}
              tone={highPriorityCount > 0 ? "destructive" : "success"}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Leaderboard */}
            <Card className="lg:col-span-7">
              <CardHeader className="space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle>Suspicion Leaderboard</CardTitle>
                    <CardDescription>
                      Priority tiers indicate investigation priority, not proof
                      of misconduct.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <select
                      aria-label="Filter by priority tier"
                      value={tierFilter}
                      onChange={(e) =>
                        setTierFilter(e.target.value as typeof tierFilter)
                      }
                      className="h-8 rounded-md border border-input bg-card px-2 text-xs"
                    >
                      <option value="ALL">All Tiers</option>
                      <option value="CRITICAL">CRITICAL</option>
                      <option value="HIGH">HIGH</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="LOW">LOW</option>
                      <option value="NORMAL">NORMAL</option>
                    </select>
                    <select
                      aria-label="Sort leaderboard"
                      value={sortBy}
                      onChange={(e) =>
                        setSortBy(e.target.value as typeof sortBy)
                      }
                      className="h-8 rounded-md border border-input bg-card px-2 text-xs"
                    >
                      <option value="score">Sort: Score</option>
                      <option value="events">Sort: Events</option>
                      <option value="name">Sort: Name</option>
                    </select>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {filteredSorted.length === 0 ? (
                  <p className="py-8 text-center text-xs text-muted-foreground">
                    No attempts match the selected filter.
                  </p>
                ) : (
                  filteredSorted.map((att) => {
                    const score = att.suspicionScore?.score ?? 0;
                    const tier = att.suspicionScore?.riskLevel ?? att.riskLevel;
                    const isSelected = selectedAttempt?.id === att.id;
                    return (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() => setSelectedAttemptId(att.id)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${isSelected
                          ? "border-primary bg-primary/5"
                          : "border-border bg-card hover:bg-secondary/50"
                          }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-foreground">
                              {att.student.name}
                            </span>
                            <span className="font-mono text-xs text-muted-foreground">
                              {att.student.studentProfile?.usn ?? ""}
                            </span>
                            <Badge variant="outline" className="text-[10px]">
                              {att.status}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {att.suspicionScore?.eventCount ?? 0} incidents ·
                            Latest:{" "}
                            {att.proctoringEvents[0]?.type ?? "Baseline normal"}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2.5">
                          <span className="font-mono text-sm font-semibold">
                            {score}
                          </span>
                          <Badge variant={tierBadgeVariant(tier)}>
                            {tier}
                          </Badge>
                        </div>
                      </button>
                    );
                  })
                )}
              </CardContent>
            </Card>

            {/* Student Inspection & Interventions */}
            <div className="space-y-6 lg:col-span-5">
              <Card>
                <CardHeader>
                  <CardTitle>
                    {selectedAttempt
                      ? `Inspect: ${selectedAttempt.student.name}`
                      : "Candidate Inspection"}
                  </CardTitle>
                  <CardDescription className="flex flex-wrap items-center gap-2">
                    {selectedAttempt ? (
                      <>
                        <span>
                          Status: {selectedAttempt.status}
                          {cameraStatuses[selectedAttempt.id]
                            ? ` · Camera: ${cameraStatuses[selectedAttempt.id].status}`
                            : ""}
                        </span>
                        <Link
                          href={`/teacher/students/${selectedAttempt.id}`}
                          className="font-medium text-primary hover:underline"
                        >
                          Inspect Performance
                        </Link>
                      </>
                    ) : (
                      "Select a candidate from the leaderboard."
                    )}
                  </CardDescription>
                </CardHeader>

                {selectedAttempt ? (
                  <CardContent className="space-y-4">
                    {/* Intervention Controls */}
                    <div className="space-y-2.5 rounded-xl border border-border bg-secondary/30 p-3.5">
                      <Label htmlFor="int-reason" className="text-xs">
                        Proctor Intervention Reason
                      </Label>
                      <Input
                        id="int-reason"
                        placeholder="e.g., Multiple faces observed in frame"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                      />

                      {interventionFeedback ? (
                        <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                          <CheckCircle2 className="size-3.5 text-primary" />
                          {interventionFeedback}
                        </p>
                      ) : null}

                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={intervening}
                          onClick={() =>
                            sendIntervention(selectedAttempt.id, "WARN")
                          }
                        >
                          <Send className="size-3.5" />
                          Warn
                        </Button>
                        {selectedAttempt.status === "IN_PROGRESS" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={intervening}
                            onClick={() =>
                              sendIntervention(selectedAttempt.id, "PAUSE")
                            }
                          >
                            <PauseCircle className="size-3.5" />
                            Pause
                          </Button>
                        ) : null}
                        {selectedAttempt.status === "PAUSED" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={intervening}
                            onClick={() =>
                              sendIntervention(selectedAttempt.id, "RESUME")
                            }
                          >
                            <PlayCircle className="size-3.5" />
                            Resume
                          </Button>
                        ) : null}
                        {selectedAttempt.status === "IN_PROGRESS" ||
                          selectedAttempt.status === "PAUSED" ? (
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={intervening}
                            onClick={() => setTerminateConfirmOpen(true)}
                          >
                            <AlertTriangle className="size-3.5" />
                            Terminate
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {/* Incident Timeline */}
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-foreground">
                        Incident Timeline ({selectedAttempt.proctoringEvents.length})
                      </p>
                      {selectedAttempt.proctoringEvents.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          No incidents recorded for this candidate.
                        </p>
                      ) : (
                        <div className="max-h-64 space-y-2 overflow-y-auto">
                          {selectedAttempt.proctoringEvents.map((evt) => (
                            <div
                              key={evt.id}
                              className="rounded-lg border border-border p-2.5 text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-semibold">
                                  {evt.type}
                                </span>
                                <Badge variant="outline" className="text-[10px]">
                                  {evt.severity}
                                </Badge>
                              </div>
                              <p className="font-mono text-[11px] text-muted-foreground">
                                {new Date(evt.serverReceivedAt).toLocaleTimeString()}
                                {evt.durationMs
                                  ? ` · ${Math.round(evt.durationMs / 1000)}s`
                                  : ""}
                                {evt.confidence
                                  ? ` · conf ${(evt.confidence * 100).toFixed(0)}%`
                                  : ""}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </CardContent>
                ) : null}
              </Card>

              {/* Latest Incoming Feed */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">
                    Latest Incoming Incidents
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {latestIncidents.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Waiting for incoming proctoring events.
                    </p>
                  ) : (
                    latestIncidents.slice(0, 6).map((evt) => (
                      <div
                        key={evt.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium">
                            {evt.studentName} ·{" "}
                            <span className="font-mono">{evt.type}</span>
                          </p>
                          <p className="font-mono text-[10px] text-muted-foreground">
                            {new Date(evt.serverReceivedAt).toLocaleTimeString()}
                          </p>
                        </div>
                        <Badge variant="outline" className="text-[10px]">
                          {evt.severity}
                        </Badge>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}

      {/* Explicit Confirmation for Terminate */}
      <Dialog
        open={terminateConfirmOpen}
        onOpenChange={setTerminateConfirmOpen}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Terminate Examination Attempt?</DialogTitle>
            <DialogDescription>
              This will immediately force-submit{" "}
              {selectedAttempt?.student.name}&apos;s attempt and record the
              action in the audit log.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setTerminateConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={intervening}
              onClick={() =>
                selectedAttempt &&
                sendIntervention(selectedAttempt.id, "FORCE_SUBMIT")
              }
            >
              Confirm Terminate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
