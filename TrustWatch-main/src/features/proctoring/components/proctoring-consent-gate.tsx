"use client";

import * as React from "react";
import {
  Camera,
  CheckCircle2,
  Loader2,
  Maximize2,
  ShieldCheck,
  XCircle,
} from "lucide-react";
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
  SUPPORTED_COCO_FORBIDDEN_CLASSES,
  type DeviceCompatibilityReport,
  type FrameInferenceResult,
  type ProctoringEngineStatus,
} from "../types";
import { checkDeviceCompatibility } from "../hooks/use-proctoring-engine";

interface ProctoringConsentGateProps {
  examCode: string;
  examTitle: string;
  status: ProctoringEngineStatus;
  statusMessage: string;
  error: string | null;
  lastFrame: FrameInferenceResult | null;
  attachVideoRef: (node: HTMLVideoElement | null) => void;
  onStartCamera: () => Promise<boolean>;
  onCalibrateAndBegin: () => void;
}

export function ProctoringConsentGate({
  examCode,
  examTitle,
  status,
  statusMessage,
  error,
  lastFrame,
  attachVideoRef,
  onStartCamera,
  onCalibrateAndBegin,
}: ProctoringConsentGateProps) {
  const [consented, setConsented] = React.useState(false);
  const [compat] = React.useState<DeviceCompatibilityReport>(() =>
    checkDeviceCompatibility()
  );

  const cameraStarted =
    status === "initializing_models" ||
    status === "ready" ||
    status === "degraded_fallback";

  return (
    <div className="mx-auto max-w-3xl p-4 py-10 sm:p-6">
      <Card className="shadow-sm">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="default" className="font-mono">
              {examCode}
            </Badge>
            <Badge variant="secondary">{statusMessage}</Badge>
          </div>
          <CardTitle className="mt-2 text-xl">
            Proctoring Consent &amp; Environment Check
          </CardTitle>
          <CardDescription>{examTitle}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Privacy & Monitoring Disclosure */}
          <div className="rounded-xl border border-border bg-secondary/40 p-4 text-xs leading-relaxed text-muted-foreground space-y-2">
            <p className="flex items-center gap-2 font-semibold text-foreground text-sm">
              <ShieldCheck className="size-4 text-primary" />
              How TrustWatch Browser AI Proctoring Works
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                All computer vision models (MediaPipe face landmarks &amp;
                COCO-SSD object detection for{" "}
                <span className="font-mono">
                  {SUPPORTED_COCO_FORBIDDEN_CLASSES.join(", ")}
                </span>
                ) run <strong>locally inside your browser</strong> via a Web
                Worker.
              </li>
              <li>
                <strong>No raw video stream is uploaded</strong> during normal
                monitoring. Only structured incident metadata is logged.
              </li>
              <li>
                Browser tab switches, window focus changes, and fullscreen exits
                are recorded during the active attempt.
              </li>
            </ul>
          </div>

          {/* Device Compatibility Matrix */}
          <div className="grid gap-2 sm:grid-cols-3 text-xs">
            {[
              { label: "Webcam API", ok: compat.hasMediaDevices },
              { label: "Web Worker", ok: compat.hasWebWorker },
              {
                label: "Desktop Viewport",
                ok: compat.viewportSupported,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between rounded-lg border border-border px-3 py-2"
              >
                <span className="font-medium text-foreground">
                  {item.label}
                </span>
                {item.ok ? (
                  <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <XCircle className="size-4 text-rose-600 dark:text-rose-400" />
                )}
              </div>
            ))}
          </div>

          {!compat.viewportSupported ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              Proctoring policy recommends a screen width of at least 768px
              (tablet or desktop) for distraction-free exam taking.
            </div>
          ) : null}

          {error ? (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs font-medium text-destructive"
            >
              {error}
            </div>
          ) : null}

          {/* Webcam Preview */}
          {cameraStarted ? (
            <div className="grid gap-4 sm:grid-cols-2 sm:items-center">
              <div className="overflow-hidden rounded-xl border border-border bg-slate-950 aspect-video">
                <video
                  ref={attachVideoRef}
                  muted
                  playsInline
                  className="size-full object-cover -scale-x-100"
                />
              </div>
              <div className="space-y-3 text-xs text-muted-foreground">
                <p className="font-semibold text-foreground text-sm">
                  Position &amp; Pose Calibration
                </p>
                <p>
                  Look directly at the screen in a well-lit room with only your
                  face visible.
                </p>
                {lastFrame ? (
                  <div className="rounded-lg border border-border bg-background p-2.5 font-mono text-[11px] space-y-1">
                    <p>Faces detected: {lastFrame.faceCount}</p>
                    <p>
                      Head pose:{" "}
                      {lastFrame.headPose
                        ? `Yaw ${lastFrame.headPose.yawDeg}° / Pitch ${lastFrame.headPose.pitchDeg}°`
                        : "Waiting for face"}
                    </p>
                    <p>Inference: {lastFrame.inferenceTimeMs}ms</p>
                  </div>
                ) : (
                  <p className="inline-flex items-center gap-1.5 text-primary">
                    <Loader2 className="size-3.5 animate-spin" />
                    Loading AI models...
                  </p>
                )}
              </div>
            </div>
          ) : null}

          {/* Consent Checkbox */}
          <label className="flex items-start gap-2.5 text-xs text-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={consented}
              onChange={(e) => setConsented(e.target.checked)}
              className="mt-0.5 size-4 rounded border-input accent-primary"
            />
            <span>
              I understand and consent to local browser-based AI proctoring and
              browser activity monitoring for this examination attempt.
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            {!cameraStarted ? (
              <Button
                disabled={!consented || status === "requesting_camera"}
                onClick={() => void onStartCamera()}
              >
                {status === "requesting_camera" ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Requesting Camera...
                  </>
                ) : (
                  <>
                    <Camera className="size-4" />
                    Enable Camera &amp; Initialize AI
                  </>
                )}
              </Button>
            ) : (
              <Button
                disabled={
                  status === "initializing_models" || !consented
                }
                onClick={onCalibrateAndBegin}
              >
                <Maximize2 className="size-4" />
                {status === "initializing_models"
                  ? "Initializing Models..."
                  : "Calibrate Pose & Begin Exam"}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
