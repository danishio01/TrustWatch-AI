import type {
  GazeEstimate,
  HeadPoseEstimate,
} from "@/features/proctoring/types";

export interface NormalizedLandmark {
  x: number;
  y: number;
  z?: number;
}

/**
 * Estimates approximate yaw and pitch (in degrees) from MediaPipe 478-point face landmarks.
 * Uses nose tip (1), left eye outer (33), right eye outer (263), forehead (10), and chin (152).
 */
export function estimateHeadPoseFromLandmarks(
  landmarks: NormalizedLandmark[]
): HeadPoseEstimate | null {
  if (!landmarks || landmarks.length < 264) return null;

  const nose = landmarks[1];
  const leftEye = landmarks[33];
  const rightEye = landmarks[263];
  const forehead = landmarks[10];
  const chin = landmarks[152];

  if (!nose || !leftEye || !rightEye || !forehead || !chin) return null;

  const eyeMidX = (leftEye.x + rightEye.x) / 2;
  const eyeMidY = (leftEye.y + rightEye.y) / 2;
  const eyeSpan = Math.max(0.01, Math.abs(rightEye.x - leftEye.x));
  const faceHeight = Math.max(0.01, Math.abs(chin.y - forehead.y));

  // Horizontal offset of nose relative to eye midpoint -> approximate yaw
  const yawRatio = (nose.x - eyeMidX) / (eyeSpan * 0.5);
  const yawDeg = Math.max(-60, Math.min(60, yawRatio * 42));

  // Vertical ratio of nose between eye midpoint and chin -> approximate pitch
  const neutralOffset = 0.24;
  const pitchRatio = (nose.y - eyeMidY) / faceHeight - neutralOffset;
  const pitchDeg = Math.max(-45, Math.min(45, pitchRatio * 95));

  return {
    yawDeg: Number(yawDeg.toFixed(1)),
    pitchDeg: Number(pitchDeg.toFixed(1)),
  };
}

export function subtractBaselinePose(
  current: HeadPoseEstimate,
  baseline: HeadPoseEstimate | null
): HeadPoseEstimate {
  if (!baseline) return current;
  return {
    yawDeg: Number((current.yawDeg - baseline.yawDeg).toFixed(1)),
    pitchDeg: Number((current.pitchDeg - baseline.pitchDeg).toFixed(1)),
  };
}

/**
 * Estimates approximate eye-gaze ratio using MediaPipe 478-point iris landmarks
 * (left iris center 468, right iris center 473) relative to eye socket corners/lids.
 * Returns null when iris landmarks are unavailable (< 478 points) or eye height is occluded.
 */
export function estimateGazeFromLandmarks(
  landmarks: NormalizedLandmark[]
): GazeEstimate | null {
  if (!landmarks || landmarks.length < 478) return null;

  const leftOuter = landmarks[33];
  const leftInner = landmarks[133];
  const leftTop = landmarks[159];
  const leftBottom = landmarks[145];
  const leftIris = landmarks[468];

  const rightInner = landmarks[362];
  const rightOuter = landmarks[263];
  const rightTop = landmarks[386];
  const rightBottom = landmarks[374];
  const rightIris = landmarks[473];

  if (
    !leftOuter ||
    !leftInner ||
    !leftTop ||
    !leftBottom ||
    !leftIris ||
    !rightInner ||
    !rightOuter ||
    !rightTop ||
    !rightBottom ||
    !rightIris
  ) {
    return null;
  }

  const leftWidth = Math.abs(leftInner.x - leftOuter.x);
  const rightWidth = Math.abs(rightOuter.x - rightInner.x);
  const leftHeight = Math.abs(leftBottom.y - leftTop.y);
  const rightHeight = Math.abs(rightBottom.y - rightTop.y);

  // If eyes are nearly closed or landmarks collapsed, tracking is unreliable
  if (
    leftWidth < 0.015 ||
    rightWidth < 0.015 ||
    leftHeight < 0.004 ||
    rightHeight < 0.004
  ) {
    return null;
  }

  const leftHoriz =
    (leftIris.x - Math.min(leftOuter.x, leftInner.x)) / leftWidth;
  const rightHoriz =
    (rightIris.x - Math.min(rightInner.x, rightOuter.x)) / rightWidth;
  const horizontalRatio = Number(
    Math.max(0, Math.min(1, (leftHoriz + rightHoriz) / 2)).toFixed(3)
  );

  const leftVert =
    (leftIris.y - Math.min(leftTop.y, leftBottom.y)) / leftHeight;
  const rightVert =
    (rightIris.y - Math.min(rightTop.y, rightBottom.y)) / rightHeight;
  const verticalRatio = Number(
    Math.max(0, Math.min(1, (leftVert + rightVert) / 2)).toFixed(3)
  );

  const dx = horizontalRatio - 0.5;
  const dy = verticalRatio - 0.5;

  let direction: GazeEstimate["direction"] = "CENTER";
  if (Math.abs(dx) >= Math.abs(dy)) {
    if (dx < -0.16) direction = "LEFT";
    else if (dx > 0.16) direction = "RIGHT";
  } else {
    if (dy < -0.18) direction = "UP";
    else if (dy > 0.18) direction = "DOWN";
  }

  const opennessScore = Math.min(1, (leftHeight + rightHeight) / 0.03);
  const confidence = Number(Math.max(0.4, Math.min(0.95, opennessScore)).toFixed(2));

  return {
    horizontalRatio,
    verticalRatio,
    direction,
    confidence,
  };
}
