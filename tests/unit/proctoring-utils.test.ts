import { describe, expect, it } from "vitest";
import { IncidentEvaluator } from "@/features/proctoring/utils/incident-evaluator";
import {
  estimateGazeFromLandmarks,
  estimateHeadPoseFromLandmarks,
  subtractBaselinePose,
} from "@/features/proctoring/utils/head-pose";

describe("IncidentEvaluator & Head Pose", () => {
  it("does not emit FACE_ABSENT on a single missed frame", () => {
    const evaluator = new IncidentEvaluator("attempt-1");
    const t0 = 1_000_000;

    const first = evaluator.evaluateFrame(
      {
        faceCount: 0,
        headPose: null,
        detectedObjects: [],
        inferenceTimeMs: 12,
        backendUsed: "worker-webgl",
      },
      t0
    );
    expect(first).toHaveLength(0);

    // Recovery after 1s (below 4s threshold)
    const recovered = evaluator.evaluateFrame(
      {
        faceCount: 1,
        headPose: { yawDeg: 0, pitchDeg: 0 },
        detectedObjects: [],
        inferenceTimeMs: 10,
        backendUsed: "worker-webgl",
      },
      t0 + 1000
    );
    expect(recovered).toHaveLength(0);
  });

  it("emits FACE_ABSENT after sustained threshold and respects cooldown", () => {
    const evaluator = new IncidentEvaluator("attempt-1");
    const t0 = 2_000_000;

    evaluator.evaluateFrame(
      {
        faceCount: 0,
        headPose: null,
        detectedObjects: [],
        inferenceTimeMs: 10,
        backendUsed: "worker-webgl",
      },
      t0
    );

    const triggered = evaluator.evaluateFrame(
      {
        faceCount: 0,
        headPose: null,
        detectedObjects: [],
        inferenceTimeMs: 10,
        backendUsed: "worker-webgl",
      },
      t0 + 4500
    );
    expect(triggered).toHaveLength(1);
    expect(triggered[0].type).toBe("FACE_ABSENT");

    // Within 8s cooldown: should not re-emit
    const suppressed = evaluator.evaluateFrame(
      {
        faceCount: 0,
        headPose: null,
        detectedObjects: [],
        inferenceTimeMs: 10,
        backendUsed: "worker-webgl",
      },
      t0 + 8000
    );
    expect(suppressed).toHaveLength(0);
  });

  it("computes head pose and subtracts baseline calibration", () => {
    const landmarks = Array.from({ length: 265 }, () => ({ x: 0.5, y: 0.5 }));
    landmarks[33] = { x: 0.35, y: 0.4 };
    landmarks[263] = { x: 0.65, y: 0.4 };
    landmarks[10] = { x: 0.5, y: 0.2 };
    landmarks[152] = { x: 0.5, y: 0.8 };
    landmarks[1] = { x: 0.5, y: 0.544 };

    const pose = estimateHeadPoseFromLandmarks(landmarks);
    expect(pose).not.toBeNull();
    expect(Math.abs(pose!.yawDeg)).toBeLessThan(2);

    const delta = subtractBaselinePose(
      { yawDeg: 25, pitchDeg: -5 },
      { yawDeg: 10, pitchDeg: -5 }
    );
    expect(delta).toEqual({ yawDeg: 15, pitchDeg: 0 });
  });

  it("estimates iris gaze only when 478 landmarks are available and detects sustained GAZE_DEVIATION", () => {
    const shortLandmarks = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5 }));
    expect(estimateGazeFromLandmarks(shortLandmarks)).toBeNull();

    const fullLandmarks = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
    fullLandmarks[33] = { x: 0.3, y: 0.4 };
    fullLandmarks[133] = { x: 0.4, y: 0.4 };
    fullLandmarks[159] = { x: 0.35, y: 0.38 };
    fullLandmarks[145] = { x: 0.35, y: 0.42 };
    fullLandmarks[468] = { x: 0.31, y: 0.4 }; // looking left

    fullLandmarks[362] = { x: 0.6, y: 0.4 };
    fullLandmarks[263] = { x: 0.7, y: 0.4 };
    fullLandmarks[386] = { x: 0.65, y: 0.38 };
    fullLandmarks[374] = { x: 0.65, y: 0.42 };
    fullLandmarks[473] = { x: 0.61, y: 0.4 }; // looking left

    const gaze = estimateGazeFromLandmarks(fullLandmarks);
    expect(gaze).not.toBeNull();
    expect(gaze!.direction).toBe("LEFT");

    const evaluator = new IncidentEvaluator("attempt-gaze");
    const t0 = 5_000_000;
    evaluator.evaluateFrame(
      {
        faceCount: 1,
        headPose: { yawDeg: 0, pitchDeg: 0 },
        gaze,
        gazeAvailable: true,
        detectedObjects: [],
        inferenceTimeMs: 12,
        backendUsed: "worker-webgl",
      },
      t0
    );

    const events = evaluator.evaluateFrame(
      {
        faceCount: 1,
        headPose: { yawDeg: 0, pitchDeg: 0 },
        gaze,
        gazeAvailable: true,
        detectedObjects: [],
        inferenceTimeMs: 12,
        backendUsed: "worker-webgl",
      },
      t0 + 4000
    );
    expect(events.some((e) => e.type === "GAZE_DEVIATION")).toBe(true);
  });

  it("detects sustained partial-out-of-frame and temporal prohibited objects", () => {
    const evaluator = new IncidentEvaluator("attempt-2");
    const t0 = 5_000_000;

    // Single frame of low-confidence cell phone (< 0.75) should NOT emit yet
    const singleObj = evaluator.evaluateFrame(
      {
        faceCount: 1,
        faceOutOfFrame: true,
        headPose: { yawDeg: 0, pitchDeg: 0 },
        detectedObjects: [{ className: "cell phone", score: 0.66 }],
        inferenceTimeMs: 12,
        backendUsed: "worker-webgl",
      },
      t0
    );
    expect(singleObj).toHaveLength(0);

    // Sustained 2nd consecutive frame + 3.1s out-of-frame emits both
    const sustained = evaluator.evaluateFrame(
      {
        faceCount: 1,
        faceOutOfFrame: true,
        headPose: { yawDeg: 0, pitchDeg: 0 },
        detectedObjects: [{ className: "cell phone", score: 0.68 }],
        inferenceTimeMs: 12,
        backendUsed: "worker-webgl",
      },
      t0 + 3100
    );
    const types = sustained.map((e) => e.type);
    expect(types).toContain("HEAD_POSE_DEVIATION");
    expect(types).toContain("FORBIDDEN_OBJECT");
  });
});
