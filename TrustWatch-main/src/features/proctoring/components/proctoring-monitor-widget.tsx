"use client";

import * as React from "react";
import { Activity, Camera, FlaskConical } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  PROCTORING_EVENT_TYPES,
  type FrameInferenceResult,
  type ProctoringEngineStatus,
  type ProctoringEventType,
  type ProctoringIncidentEvent,
} from "../types";

interface ProctoringMonitorWidgetProps {
  status: ProctoringEngineStatus;
  statusMessage: string;
  lastFrame: FrameInferenceResult | null;
  events: ProctoringIncidentEvent[];
  attachVideoRef: (node: HTMLVideoElement | null) => void;
  onSimulateEvent?: (type: ProctoringEventType) => void;
}

export function ProctoringMonitorWidget({
  status,
  statusMessage,
  lastFrame,
  events,
  attachVideoRef,
  onSimulateEvent,
}: ProctoringMonitorWidgetProps) {
  const [devOpen, setDevOpen] = React.useState(false);

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2 space-y-0 pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Camera className="size-4 text-primary" />
          AI Proctoring
        </CardTitle>
        <Badge
          variant={
            status === "ready"
              ? "success"
              : status === "degraded_fallback"
                ? "warning"
                : "secondary"
          }
          className="text-[10px]"
        >
          {status === "ready" ? "Active" : status}
        </Badge>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="overflow-hidden rounded-lg border border-border bg-slate-950 aspect-video">
          <video
            ref={attachVideoRef}
            muted
            playsInline
            className="size-full object-cover -scale-x-100"
          />
        </div>

        <p className="text-[11px] text-muted-foreground">{statusMessage}</p>

        {lastFrame ? (
          <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-background p-2 font-mono text-[11px]">
            <span>Faces: {lastFrame.faceCount}</span>
            <span>Time: {lastFrame.inferenceTimeMs}ms</span>
            <span>
              Yaw: {lastFrame.headPose ? `${lastFrame.headPose.yawDeg}°` : "—"}
            </span>
            <span>
              Gaze:{" "}
              {lastFrame.gazeAvailable && lastFrame.gaze
                ? lastFrame.gaze.direction
                : "Limited"}
            </span>
          </div>
        ) : null}

        {events.length > 0 ? (
          <div className="space-y-1.5">
            <p className="flex items-center gap-1 text-[11px] font-semibold text-foreground">
              <Activity className="size-3 text-primary" />
              Recent Local Events
            </p>
            <div className="max-h-28 space-y-1 overflow-y-auto">
              {events.slice(0, 4).map((evt) => (
                <div
                  key={evt.eventId}
                  className="flex items-center justify-between rounded-md border border-border px-2 py-1 text-[10px]"
                >
                  <span className="font-mono font-medium">
                    {evt.type}
                    {evt.isSimulated ? " (SIM)" : ""}
                  </span>
                  <Badge variant="outline" className="text-[9px]">
                    {evt.severity}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {process.env.NODE_ENV !== "production" && onSimulateEvent ? (
          <div className="border-t border-border pt-2">
            <button
              type="button"
              onClick={() => setDevOpen((v) => !v)}
              className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <FlaskConical className="size-3" />
              {devOpen ? "Hide Dev Event Simulator" : "Dev Event Simulator"}
            </button>
            {devOpen ? (
              <div className="mt-2 flex flex-wrap gap-1">
                {PROCTORING_EVENT_TYPES.map((type) => (
                  <Button
                    key={type}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 px-2 text-[10px] font-mono"
                    onClick={() => onSimulateEvent(type)}
                  >
                    {type}
                  </Button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
