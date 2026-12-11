/// <reference lib="webworker" />

import * as tf from "@tensorflow/tfjs";
import * as cocoSsd from "@tensorflow-models/coco-ssd";
import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import {
  SUPPORTED_COCO_FORBIDDEN_CLASSES,
  type FrameInferenceResult,
} from "../types";
import {
  estimateGazeFromLandmarks,
  estimateHeadPoseFromLandmarks,
} from "../utils/head-pose";

type WorkerInboundMessage =
  | {
      type: "INIT";
      confidenceThreshold?: number;
    }
  | {
      type: "PROCESS_FRAME";
      bitmap: ImageBitmap;
      confidenceThreshold: number;
    }
  | {
      type: "DISPOSE";
    };

let faceLandmarker: FaceLandmarker | null = null;
let cocoModel: cocoSsd.ObjectDetection | null = null;
let canvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;
let isProcessing = false;
let backendUsed: FrameInferenceResult["backendUsed"] = "worker-cpu";

const MEDIAPIPE_WASM_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm";
const FACE_LANDMARKER_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

async function initializeModels() {
  if (typeof OffscreenCanvas === "undefined") {
    throw new Error("OffscreenCanvas is not supported in this browser worker.");
  }

  // Try WebGL backend first, fall back gracefully to CPU
  try {
    await tf.setBackend("webgl");
    await tf.ready();
    backendUsed = "worker-webgl";
  } catch {
    await tf.setBackend("cpu");
    await tf.ready();
    backendUsed = "worker-cpu";
  }

  const [visionResult, cocoResult] = await Promise.allSettled([
    (async () => {
      const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
      const baseOptions = {
        modelAssetPath: FACE_LANDMARKER_MODEL_URL,
      };
      try {
        return await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            ...baseOptions,
            delegate: backendUsed === "worker-webgl" ? "GPU" : "CPU",
          },
          runningMode: "IMAGE",
          numFaces: 4,
          minFaceDetectionConfidence: 0.45,
          minFacePresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        });
      } catch {
        backendUsed = "worker-cpu";
        return await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { ...baseOptions, delegate: "CPU" },
          runningMode: "IMAGE",
          numFaces: 4,
          minFaceDetectionConfidence: 0.45,
          minFacePresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        });
      }
    })(),
    (async () => {
      try {
        return await cocoSsd.load({ base: "mobilenet_v2" });
      } catch {
        return await cocoSsd.load({ base: "lite_mobilenet_v2" });
      }
    })(),
  ]);

  if (visionResult.status === "fulfilled") {
    faceLandmarker = visionResult.value;
  }
  if (cocoResult.status === "fulfilled") {
    cocoModel = cocoResult.value;
  }

  if (!faceLandmarker && !cocoModel) {
    throw new Error("Both FaceLandmarker and COCO-SSD failed to initialize.");
  }
}

self.onmessage = async (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;

  if (msg.type === "INIT") {
    try {
      await initializeModels();
      self.postMessage({ type: "READY", backendUsed });
    } catch (err) {
      self.postMessage({
        type: "ERROR",
        error:
          err instanceof Error
            ? err.message
            : "Failed to initialize proctoring models in worker.",
      });
    }
    return;
  }

  if (msg.type === "DISPOSE") {
    try {
      faceLandmarker?.close();
      faceLandmarker = null;
      cocoModel = null;
      canvas = null;
      ctx = null;
      tf.disposeVariables();
    } catch {
      // Ignore cleanup errors
    }
    return;
  }

  if (msg.type === "PROCESS_FRAME") {
    const { bitmap, confidenceThreshold } = msg;

    if (isProcessing || (!faceLandmarker && !cocoModel)) {
      bitmap.close();
      return;
    }

    isProcessing = true;
    const startedAt = performance.now();

    try {
      if (
        !canvas ||
        canvas.width !== bitmap.width ||
        canvas.height !== bitmap.height
      ) {
        canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        ctx = canvas.getContext("2d", { willReadFrequently: true });
      }

      if (!ctx) {
        throw new Error("Unable to acquire OffscreenCanvas 2D context.");
      }

      ctx.drawImage(bitmap, 0, 0);

      let faceCount = 0;
      let faceOutOfFrame = false;
      let headPose = null;
      let gazeAvailable = false;
      let gaze = null;

      if (faceLandmarker) {
        const faceResult = faceLandmarker.detect(canvas);
        faceCount = faceResult.faceLandmarks.length;
        const primaryLandmarks =
          faceCount >= 1 ? faceResult.faceLandmarks[0] : null;

        if (primaryLandmarks) {
          headPose = estimateHeadPoseFromLandmarks(primaryLandmarks);
          gazeAvailable = primaryLandmarks.length >= 478;
          gaze = estimateGazeFromLandmarks(primaryLandmarks);

          const nose = primaryLandmarks[1];
          const leftCheek = primaryLandmarks[234];
          const rightCheek = primaryLandmarks[454];
          const keyPts = [nose, leftCheek, rightCheek].filter(Boolean);
          faceOutOfFrame = keyPts.some(
            (p) => p.x < 0.03 || p.x > 0.97 || p.y < 0.03 || p.y > 0.97
          );
        }
      }

      let detectedObjects: { className: string; score: number }[] = [];
      if (cocoModel) {
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const rawDetections = await cocoModel.detect(imageData);
        const supportedSet = new Set<string>(SUPPORTED_COCO_FORBIDDEN_CLASSES);
        detectedObjects = rawDetections
          .filter(
            (d) =>
              supportedSet.has(d.class) && d.score >= confidenceThreshold
          )
          .map((d) => ({
            className: d.class,
            score: Number(d.score.toFixed(3)),
          }));
      }

      const result: FrameInferenceResult = {
        faceCount,
        faceOutOfFrame,
        headPose,
        gaze,
        gazeAvailable,
        detectedObjects,
        inferenceTimeMs: Math.round(performance.now() - startedAt),
        backendUsed,
      };

      self.postMessage({ type: "RESULT", result });
    } catch (err) {
      self.postMessage({
        type: "FRAME_ERROR",
        error: err instanceof Error ? err.message : "Frame inference failed.",
      });
    } finally {
      bitmap.close();
      isProcessing = false;
    }
  }
};
