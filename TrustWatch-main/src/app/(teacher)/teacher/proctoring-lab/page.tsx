"use client";

import * as React from "react";
import { Camera, Crosshair, Square } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useProctoringEngine } from "@/features/proctoring/hooks/use-proctoring-engine";
import { ProctoringMonitorWidget } from "@/features/proctoring/components/proctoring-monitor-widget";

export default function ProctoringLabPage() {
  const [active, setActive] = React.useState(false);

  const proctoring = useProctoringEngine({
    attemptId: "DEV-LAB-ATTEMPT",
    enabled: active,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Proctoring Engine Lab"
        description="Authorized development sandbox to verify webcam, MediaPipe, COCO-SSD, Web Worker, and incident events."
        badge="Dev Sandbox"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {!active ? (
              <Button
                onClick={async () => {
                  const ok = await proctoring.startEngine();
                  if (ok) setActive(true);
                }}
              >
                <Camera className="size-4" />
                Start Proctoring Engine
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  onClick={() => proctoring.calibrateBaseline()}
                >
                  <Crosshair className="size-4" />
                  Calibrate Neutral Pose
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => {
                    proctoring.stopEngine();
                    setActive(false);
                  }}
                >
                  <Square className="size-4" />
                  Stop Engine
                </Button>
              </>
            )}
          </div>
        }
      />

      {proctoring.error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs font-medium text-destructive">
          {proctoring.error}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <ProctoringMonitorWidget
            status={proctoring.status}
            statusMessage={proctoring.statusMessage}
            lastFrame={proctoring.lastFrame}
            events={proctoring.events}
            attachVideoRef={proctoring.attachVideoRef}
            onSimulateEvent={proctoring.simulateEvent}
          />
        </div>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Generated Incident Event Stream</CardTitle>
            <CardDescription>
              Standardized JSON payloads produced locally before real-time
              Socket.IO transmission.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {proctoring.events.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No incident events recorded yet. Start the engine or trigger a
                simulated event from the Dev Event Simulator.
              </p>
            ) : (
              <div className="max-h-96 space-y-2 overflow-y-auto">
                {proctoring.events.map((evt) => (
                  <pre
                    key={evt.eventId}
                    className="overflow-x-auto rounded-lg border border-border bg-secondary/40 p-3 font-mono text-[11px] text-foreground"
                  >
                    {JSON.stringify(evt, null, 2)}
                  </pre>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
