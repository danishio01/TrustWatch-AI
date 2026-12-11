import {
  DEFAULT_PROCTORING_CONFIG,
  type FrameInferenceResult,
  type GazeEstimate,
  type HeadPoseEstimate,
  type ProctoringConfig,
  type ProctoringIncidentEvent,
  type ProctoringSeverity,
} from "../types";
import { subtractBaselinePose } from "./head-pose";

export class IncidentEvaluator {
  private baselinePose: HeadPoseEstimate | null = null;
  private baselineGaze: GazeEstimate | null = null;
  private faceAbsentSince: number | null = null;
  private faceAbsentEmitted = false;
  private multiFaceSince: number | null = null;
  private headPoseDeviatedSince: number | null = null;
  private gazeDeviatedSince: number | null = null;
  private gazeUnavailableSince: number | null = null;
  private gazeHistory: GazeEstimate[] = [];
  private objectStreak = new Map<string, number>();
  private lastEmittedAt = new Map<string, number>();

  constructor(
    private readonly attemptId: string,
    private config: ProctoringConfig = DEFAULT_PROCTORING_CONFIG
  ) {}

  updateConfig(nextConfig: ProctoringConfig) {
    this.config = nextConfig;
  }

  setBaselinePose(pose: HeadPoseEstimate) {
    this.baselinePose = pose;
  }

  getBaselinePose(): HeadPoseEstimate | null {
    return this.baselinePose;
  }

  setBaselineGaze(gaze: GazeEstimate | null) {
    this.baselineGaze = gaze;
  }

  private canEmit(key: string, now: number): boolean {
    const last = this.lastEmittedAt.get(key);
    if (last !== undefined && now - last < this.config.cooldownMs) return false;
    this.lastEmittedAt.set(key, now);
    return true;
  }

  createEvent(
    type: ProctoringIncidentEvent["type"],
    severity: ProctoringSeverity,
    metadata: ProctoringIncidentEvent["metadata"],
    options?: { durationMs?: number; confidence?: number; isSimulated?: boolean }
  ): ProctoringIncidentEvent {
    return {
      eventId:
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      attemptId: this.attemptId,
      type,
      timestamp: new Date().toISOString(),
      severity,
      durationMs: options?.durationMs,
      confidence: options?.confidence,
      isSimulated: options?.isSimulated,
      metadata,
    };
  }

  evaluateFrame(
    result: FrameInferenceResult,
    now = Date.now()
  ): ProctoringIncidentEvent[] {
    const emitted: ProctoringIncidentEvent[] = [];

    // 1. Face Absence & Recovery (after configurable grace period, never single missed frame)
    if (result.faceCount === 0) {
      if (this.faceAbsentSince === null) {
        this.faceAbsentSince = now;
        this.faceAbsentEmitted = false;
      } else {
        const durationMs = now - this.faceAbsentSince;
        if (
          durationMs >= this.config.faceAbsentThresholdMs &&
          this.canEmit("FACE_ABSENT", now)
        ) {
          this.faceAbsentEmitted = true;
          emitted.push(
            this.createEvent(
              "FACE_ABSENT",
              durationMs > 10_000 ? "HIGH" : "MEDIUM",
              { faceCount: 0, incidentStatus: "ACTIVE" },
              { durationMs, confidence: 0.92 }
            )
          );
        }
      }
    } else {
      this.faceAbsentSince = null;
      this.faceAbsentEmitted = false;
    }

    // 2. Multiple Faces
    if (result.faceCount > 1) {
      if (this.multiFaceSince === null) {
        this.multiFaceSince = now;
      } else {
        const durationMs = now - this.multiFaceSince;
        if (
          durationMs >= this.config.multiFaceThresholdMs &&
          this.canEmit("MULTIPLE_FACES", now)
        ) {
          emitted.push(
            this.createEvent(
              "MULTIPLE_FACES",
              "HIGH",
              { faceCount: result.faceCount, incidentStatus: "ACTIVE" },
              { durationMs, confidence: 0.92 }
            )
          );
        }
      }
    } else {
      this.multiFaceSince = null;
    }

    // 3. Calibrated Head-Pose Deviation & Partial-Frame Detection
    if (result.faceCount === 1 && (result.headPose || result.faceOutOfFrame)) {
      const relative = result.headPose
        ? subtractBaselinePose(result.headPose, this.baselinePose)
        : { yawDeg: 0, pitchDeg: 0 };
      const yawExceeded = Math.abs(relative.yawDeg) > this.config.yawThresholdDeg;
      const pitchExceeded =
        Math.abs(relative.pitchDeg) > this.config.pitchThresholdDeg;
      const exceeded =
        Boolean(result.faceOutOfFrame) || yawExceeded || pitchExceeded;

      if (exceeded) {
        if (this.headPoseDeviatedSince === null) {
          this.headPoseDeviatedSince = now;
        } else {
          const durationMs = now - this.headPoseDeviatedSince;
          if (
            durationMs >= this.config.headPoseDurationMs &&
            this.canEmit("HEAD_POSE_DEVIATION", now)
          ) {
            const direction = result.faceOutOfFrame
              ? "PARTIAL_OUT_OF_FRAME"
              : yawExceeded
                ? relative.yawDeg < 0
                  ? "LOOKING_LEFT"
                  : "LOOKING_RIGHT"
                : relative.pitchDeg < 0
                  ? "LOOKING_UP"
                  : "LOOKING_DOWN";

            emitted.push(
              this.createEvent(
                "HEAD_POSE_DEVIATION",
                result.faceOutOfFrame ? "MEDIUM" : "LOW",
                {
                  yawDeg: relative.yawDeg,
                  pitchDeg: relative.pitchDeg,
                  direction,
                  faceOutOfFrame: Boolean(result.faceOutOfFrame),
                  incidentStatus: "ACTIVE",
                },
                { durationMs, confidence: 0.82 }
              )
            );
          }
        }
      } else {
        this.headPoseDeviatedSince = null;
      }
    } else {
      this.headPoseDeviatedSince = null;
    }

    // 4. Calibrated Eye-Gaze Deviation with temporal smoothing
    if (
      result.faceCount === 1 &&
      result.gazeAvailable &&
      result.gaze &&
      result.gaze.confidence >= 0.55
    ) {
      this.gazeUnavailableSince = null;
      this.gazeHistory.push(result.gaze);
      if (this.gazeHistory.length > 3) this.gazeHistory.shift();

      const avgH =
        this.gazeHistory.reduce((s, g) => s + g.horizontalRatio, 0) /
        this.gazeHistory.length;
      const avgV =
        this.gazeHistory.reduce((s, g) => s + g.verticalRatio, 0) /
        this.gazeHistory.length;

      const baseH = this.baselineGaze?.horizontalRatio ?? 0.5;
      const baseV = this.baselineGaze?.verticalRatio ?? 0.5;
      const dh = Math.abs(avgH - baseH);
      const dv = Math.abs(avgV - baseV);

      const gazeExceeded =
        dh > this.config.gazeHorizontalThreshold ||
        dv > this.config.gazeVerticalThreshold;

      if (gazeExceeded) {
        if (this.gazeDeviatedSince === null) {
          this.gazeDeviatedSince = now;
        } else {
          const durationMs = now - this.gazeDeviatedSince;
          if (
            durationMs >= this.config.gazeDurationMs &&
            this.canEmit("GAZE_DEVIATION", now)
          ) {
            emitted.push(
              this.createEvent(
                "GAZE_DEVIATION",
                "LOW",
                {
                  direction: result.gaze.direction,
                  horizontalRatio: Number(avgH.toFixed(3)),
                  verticalRatio: Number(avgV.toFixed(3)),
                  incidentStatus: "ACTIVE",
                },
                { durationMs, confidence: result.gaze.confidence }
              )
            );
          }
        }
      } else {
        this.gazeDeviatedSince = null;
      }
    } else if (result.faceCount === 1 && !result.gaze) {
      this.gazeDeviatedSince = null;
      if (this.gazeUnavailableSince === null) {
        this.gazeUnavailableSince = now;
      } else if (
        now - this.gazeUnavailableSince >= this.config.gazeDurationMs * 1.5 &&
        this.canEmit("GAZE_UNAVAILABLE", now)
      ) {
        emitted.push(
          this.createEvent(
            "GAZE_DEVIATION",
            "LOW",
            {
              direction: "EYES_UNAVAILABLE",
              incidentStatus: "ACTIVE",
            },
            { durationMs: now - this.gazeUnavailableSince, confidence: 0.6 }
          )
        );
      }
    } else {
      this.gazeDeviatedSince = null;
      this.gazeUnavailableSince = null;
      this.gazeHistory = [];
    }

    // 5. Supported COCO-SSD Forbidden Objects (with 2-frame or high-confidence temporal validation)
    const seenThisFrame = new Set<string>();
    for (const obj of result.detectedObjects) {
      seenThisFrame.add(obj.className);
      const streak = (this.objectStreak.get(obj.className) ?? 0) + 1;
      this.objectStreak.set(obj.className, streak);

      if (
        (streak >= 2 || obj.score >= 0.75) &&
        this.canEmit(`OBJ:${obj.className}`, now)
      ) {
        emitted.push(
          this.createEvent(
            "FORBIDDEN_OBJECT",
            obj.className === "cell phone" ? "HIGH" : "MEDIUM",
            { detectedClass: obj.className, consecutiveFrames: streak },
            { confidence: obj.score }
          )
        );
      }
    }
    for (const key of this.objectStreak.keys()) {
      if (!seenThisFrame.has(key)) {
        this.objectStreak.delete(key);
      }
    }

    return emitted;
  }
}
