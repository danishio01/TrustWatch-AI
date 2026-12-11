export const PROCTORING_EVENT_TYPES = [
  "FACE_ABSENT",
  "MULTIPLE_FACES",
  "HEAD_POSE_DEVIATION",
  "GAZE_DEVIATION",
  "FORBIDDEN_OBJECT",
  "TAB_SWITCH",
  "WINDOW_BLUR",
  "FULLSCREEN_EXIT",
  "CAMERA_INTERRUPTED",
] as const;

export type ProctoringEventType = (typeof PROCTORING_EVENT_TYPES)[number];

export type ProctoringSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type CameraStatusState =
  | "CAMERA_INITIALIZING"
  | "CAMERA_ACTIVE"
  | "CAMERA_PERMISSION_DENIED"
  | "CAMERA_UNAVAILABLE"
  | "CAMERA_INTERRUPTED"
  | "CAMERA_RECONNECTING";

/**
 * COCO-SSD is trained on the 80-class COCO dataset.
 * Only these verified COCO classes are supported and advertised for exam monitoring.
 */
export const SUPPORTED_COCO_FORBIDDEN_CLASSES = [
  "cell phone",
  "book",
  "laptop",
] as const;

export type SupportedForbiddenClass =
  (typeof SUPPORTED_COCO_FORBIDDEN_CLASSES)[number];

export interface ProctoringIncidentEvent {
  eventId: string;
  attemptId: string;
  type: ProctoringEventType;
  timestamp: string;
  durationMs?: number;
  confidence?: number;
  severity: ProctoringSeverity;
  isSimulated?: boolean;
  metadata: Record<string, string | number | boolean | null>;
}

export interface HeadPoseEstimate {
  yawDeg: number;
  pitchDeg: number;
}

export interface GazeEstimate {
  horizontalRatio: number; // 0 = left, 0.5 = center, 1 = right
  verticalRatio: number; // 0 = up, 0.5 = center, 1 = down
  direction: "CENTER" | "LEFT" | "RIGHT" | "UP" | "DOWN";
  confidence: number;
}

export interface ProctoringConfig {
  inferenceIntervalMs: number;
  faceAbsentThresholdMs: number;
  multiFaceThresholdMs: number;
  headPoseDurationMs: number;
  gazeDurationMs: number;
  yawThresholdDeg: number;
  pitchThresholdDeg: number;
  gazeHorizontalThreshold: number;
  gazeVerticalThreshold: number;
  objectConfidenceThreshold: number;
  forbiddenClasses: readonly SupportedForbiddenClass[];
  cooldownMs: number;
}

export const DEFAULT_PROCTORING_CONFIG: ProctoringConfig = {
  inferenceIntervalMs: 1000,
  faceAbsentThresholdMs: 3000,
  multiFaceThresholdMs: 1500,
  headPoseDurationMs: 3000,
  gazeDurationMs: 3500,
  yawThresholdDeg: 24,
  pitchThresholdDeg: 20,
  gazeHorizontalThreshold: 0.19,
  gazeVerticalThreshold: 0.22,
  objectConfidenceThreshold: 0.62,
  forbiddenClasses: SUPPORTED_COCO_FORBIDDEN_CLASSES,
  cooldownMs: 8000,
};

export type ProctoringEngineStatus =
  | "idle"
  | "requesting_camera"
  | "initializing_models"
  | "ready"
  | "degraded_fallback"
  | "error";

export interface DeviceCompatibilityReport {
  hasMediaDevices: boolean;
  hasWebWorker: boolean;
  hasOffscreenCanvas: boolean;
  hasWebGL: boolean;
  fullscreenSupported: boolean;
  viewportSupported: boolean;
}

export interface FrameInferenceResult {
  faceCount: number;
  faceOutOfFrame?: boolean;
  headPose: HeadPoseEstimate | null;
  gaze?: GazeEstimate | null;
  gazeAvailable?: boolean;
  detectedObjects: {
    className: string;
    score: number;
  }[];
  inferenceTimeMs: number;
  backendUsed: "worker-webgl" | "worker-cpu" | "main-thread";
}
