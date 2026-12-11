"use client";

import * as React from "react";
import {
  DEFAULT_PROCTORING_CONFIG,
  type CameraStatusState,
  type DeviceCompatibilityReport,
  type FrameInferenceResult,
  type HeadPoseEstimate,
  type ProctoringConfig,
  type ProctoringEngineStatus,
  type ProctoringEventType,
  type ProctoringIncidentEvent,
} from "../types";
import { IncidentEvaluator } from "../utils/incident-evaluator";

export function checkDeviceCompatibility(): DeviceCompatibilityReport {
  if (typeof window === "undefined") {
    return {
      hasMediaDevices: false,
      hasWebWorker: false,
      hasOffscreenCanvas: false,
      hasWebGL: false,
      fullscreenSupported: false,
      viewportSupported: false,
    };
  }

  let hasWebGL = false;
  try {
    const canvas = document.createElement("canvas");
    hasWebGL = Boolean(
      canvas.getContext("webgl2") || canvas.getContext("webgl")
    );
  } catch {
    hasWebGL = false;
  }

  return {
    hasMediaDevices: Boolean(navigator.mediaDevices?.getUserMedia),
    hasWebWorker: typeof Worker !== "undefined",
    hasOffscreenCanvas: typeof OffscreenCanvas !== "undefined",
    hasWebGL,
    fullscreenSupported: Boolean(document.documentElement?.requestFullscreen),
    viewportSupported: window.innerWidth >= 768,
  };
}

interface UseProctoringEngineOptions {
  attemptId: string;
  enabled: boolean;
  config?: ProctoringConfig;
  onIncident?: (event: ProctoringIncidentEvent) => void;
  onCameraStatusChange?: (state: CameraStatusState, detail?: string) => void;
}

export function useProctoringEngine({
  attemptId,
  enabled,
  config = DEFAULT_PROCTORING_CONFIG,
  onIncident,
  onCameraStatusChange,
}: UseProctoringEngineOptions) {
  const [status, setStatus] = React.useState<ProctoringEngineStatus>("idle");
  const [cameraState, setCameraState] = React.useState<CameraStatusState>(
    "CAMERA_INITIALIZING"
  );
  const [statusMessage, setStatusMessage] = React.useState<string>(
    "Awaiting camera consent"
  );
  const [error, setError] = React.useState<string | null>(null);
  const [stream, setStream] = React.useState<MediaStream | null>(null);
  const [lastFrame, setLastFrame] = React.useState<FrameInferenceResult | null>(
    null
  );
  const [calibratedPose, setCalibratedPose] =
    React.useState<HeadPoseEstimate | null>(null);
  const [events, setEvents] = React.useState<ProctoringIncidentEvent[]>([]);
  const [isFullscreen, setIsFullscreen] = React.useState(false);

  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const workerRef = React.useRef<Worker | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const evaluatorRef = React.useRef<IncidentEvaluator>(
    new IncidentEvaluator(attemptId, config)
  );
  const onIncidentRef = React.useRef(onIncident);
  const onCameraStatusRef = React.useRef(onCameraStatusChange);

  React.useEffect(() => {
    onIncidentRef.current = onIncident;
  }, [onIncident]);

  React.useEffect(() => {
    onCameraStatusRef.current = onCameraStatusChange;
  }, [onCameraStatusChange]);

  const updateCameraState = React.useCallback(
    (next: CameraStatusState, detail?: string) => {
      setCameraState(next);
      onCameraStatusRef.current?.(next, detail);
    },
    []
  );

  React.useEffect(() => {
    evaluatorRef.current = new IncidentEvaluator(attemptId, config);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attemptId]);

  React.useEffect(() => {
    evaluatorRef.current.updateConfig(config);
  }, [config]);

  const recordEvent = React.useCallback((evt: ProctoringIncidentEvent) => {
    setEvents((prev) => [evt, ...prev].slice(0, 100));
    onIncidentRef.current?.(evt);
  }, []);

  const stopEngine = React.useCallback(() => {
    if (workerRef.current) {
      try {
        workerRef.current.postMessage({ type: "DISPOSE" });
        workerRef.current.terminate();
      } catch {
        // Ignore cleanup errors
      }
      workerRef.current = null;
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.onended = null;
        track.stop();
      }
      streamRef.current = null;
    }

    setStream(null);
    setStatus("idle");
    setStatusMessage("Proctoring stopped");
  }, []);

  const startEngine = React.useCallback(async () => {
    setError(null);
    setStatus("requesting_camera");
    updateCameraState("CAMERA_INITIALIZING", "Requesting webcam permission");
    setStatusMessage("Requesting webcam access...");

    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("error");
      updateCameraState("CAMERA_UNAVAILABLE", "MediaDevices API unsupported");
      setError("This browser does not support webcam access (MediaDevices).");
      return false;
    }

    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: "user",
        },
        audio: false,
      });

      streamRef.current = mediaStream;
      setStream(mediaStream);
      updateCameraState("CAMERA_ACTIVE", "Webcam stream active");

      const videoTrack = mediaStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          const evt = evaluatorRef.current.createEvent(
            "CAMERA_INTERRUPTED",
            "HIGH",
            { reason: "Video track ended unexpectedly" }
          );
          recordEvent(evt);
          updateCameraState("CAMERA_INTERRUPTED", "Video track ended unexpectedly");
          setStatus("degraded_fallback");
          setStatusMessage("Camera stream interrupted");
        };
      }

      // Initialize Web Worker for MediaPipe + COCO-SSD
      setStatus("initializing_models");
      setStatusMessage("Loading browser AI models in Web Worker...");

      if (typeof Worker === "undefined") {
        setStatus("degraded_fallback");
        setStatusMessage(
          "Web Workers unavailable — browser behavior monitoring active."
        );
        return true;
      }

      const worker = new Worker(
        new URL("../workers/proctoring.worker.ts", import.meta.url),
        { type: "module" }
      );
      workerRef.current = worker;

      worker.onmessage = (
        msg: MessageEvent<
          | { type: "READY"; backendUsed: FrameInferenceResult["backendUsed"] }
          | { type: "RESULT"; result: FrameInferenceResult }
          | { type: "ERROR"; error: string }
          | { type: "FRAME_ERROR"; error: string }
        >
      ) => {
        const data = msg.data;
        if (data.type === "READY") {
          setStatus("ready");
          setStatusMessage(`AI Proctoring Active (${data.backendUsed})`);
        } else if (data.type === "RESULT") {
          setLastFrame(data.result);
          const newEvents = evaluatorRef.current.evaluateFrame(data.result);
          for (const evt of newEvents) {
            recordEvent(evt);
          }
        } else if (data.type === "FRAME_ERROR") {
          console.warn("Proctoring frame inference error:", data.error);
        } else if (data.type === "ERROR") {
          setStatus("degraded_fallback");
          setStatusMessage(
            `Model fallback (${data.error}) — browser monitoring active`
          );
        }
      };

      worker.onerror = () => {
        setStatus("degraded_fallback");
        setStatusMessage(
          "Worker initialization failed — browser monitoring active"
        );
      };

      worker.postMessage({
        type: "INIT",
        confidenceThreshold: config.objectConfidenceThreshold,
      });

      return true;
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        updateCameraState("CAMERA_PERMISSION_DENIED", "Camera permission denied");
        setError(
          "Camera permission was denied. Enable webcam access in your browser settings to continue."
        );
      } else if (name === "NotFoundError") {
        updateCameraState("CAMERA_UNAVAILABLE", "No webcam device found");
        setError("No webcam device was detected on this computer.");
      } else if (name === "NotReadableError") {
        updateCameraState("CAMERA_UNAVAILABLE", "Webcam in use by another app");
        setError(
          "Webcam is currently in use by another application. Close it and retry."
        );
      } else {
        updateCameraState("CAMERA_UNAVAILABLE", "Webcam initialization failed");
        setError("Unable to initialize webcam. Please check device settings.");
      }
      setStatus("error");
      return false;
    }
  }, [config.objectConfidenceThreshold, recordEvent, updateCameraState]);

  // Bind stream to <video> element whenever ref or stream updates
  const attachVideoRef = React.useCallback(
    (node: HTMLVideoElement | null) => {
      videoRef.current = node;
      if (node && streamRef.current && node.srcObject !== streamRef.current) {
        node.srcObject = streamRef.current;
        void node.play().catch(() => {});
      }
    },
    []
  );

  // Throttled frame sampling loop -> Web Worker
  React.useEffect(() => {
    if (!enabled || status !== "ready") return;

    const timer = setInterval(async () => {
      const video = videoRef.current;
      const worker = workerRef.current;
      if (
        !video ||
        !worker ||
        video.readyState < 2 ||
        video.videoWidth === 0 ||
        video.videoHeight === 0
      ) {
        return;
      }

      try {
        const bitmap = await createImageBitmap(video);
        worker.postMessage(
          {
            type: "PROCESS_FRAME",
            bitmap,
            confidenceThreshold: config.objectConfidenceThreshold,
          },
          [bitmap]
        );
      } catch {
        // Ignore transient frame capture errors
      }
    }, config.inferenceIntervalMs);

    return () => clearInterval(timer);
  }, [enabled, status, config.inferenceIntervalMs, config.objectConfidenceThreshold]);

  // Browser-native behavior listeners
  React.useEffect(() => {
    if (!enabled) return;

    const onVisibilityChange = () => {
      if (document.hidden) {
        recordEvent(
          evaluatorRef.current.createEvent("TAB_SWITCH", "MEDIUM", {
            visibilityState: document.visibilityState,
          })
        );
      }
    };

    const onWindowBlur = () => {
      recordEvent(
        evaluatorRef.current.createEvent("WINDOW_BLUR", "LOW", {
          reason: "Window lost focus",
        })
      );
    };

    const onFullscreenChange = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      if (!fs) {
        recordEvent(
          evaluatorRef.current.createEvent("FULLSCREEN_EXIT", "MEDIUM", {
            reason: "Exited fullscreen mode",
          })
        );
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onWindowBlur);
    document.addEventListener("fullscreenchange", onFullscreenChange);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onWindowBlur);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, [enabled, recordEvent]);

  // Cleanup on unmount
  React.useEffect(() => {
    return () => {
      stopEngine();
    };
  }, [stopEngine]);

  const calibrateBaseline = React.useCallback(() => {
    if (lastFrame?.gaze) {
      evaluatorRef.current.setBaselineGaze(lastFrame.gaze);
    }
    if (lastFrame?.headPose) {
      evaluatorRef.current.setBaselinePose(lastFrame.headPose);
      setCalibratedPose(lastFrame.headPose);
      return true;
    }
    const neutral = { yawDeg: 0, pitchDeg: 0 };
    evaluatorRef.current.setBaselinePose(neutral);
    setCalibratedPose(neutral);
    return false;
  }, [lastFrame]);

  const enterFullscreen = React.useCallback(async () => {
    try {
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
        return true;
      }
    } catch {
      // User or browser blocked fullscreen
    }
    return false;
  }, []);

  const simulateEvent = React.useCallback(
    (type: ProctoringEventType) => {
      const severityMap: Record<
        ProctoringEventType,
        ProctoringIncidentEvent["severity"]
      > = {
        FACE_ABSENT: "MEDIUM",
        MULTIPLE_FACES: "HIGH",
        HEAD_POSE_DEVIATION: "LOW",
        GAZE_DEVIATION: "LOW",
        FORBIDDEN_OBJECT: "HIGH",
        TAB_SWITCH: "MEDIUM",
        WINDOW_BLUR: "LOW",
        FULLSCREEN_EXIT: "MEDIUM",
        CAMERA_INTERRUPTED: "HIGH",
      };

      const evt = evaluatorRef.current.createEvent(
        type,
        severityMap[type],
        { simulatedBy: "dev_test_mode" },
        { confidence: 1, durationMs: 3000, isSimulated: true }
      );
      recordEvent(evt);
      return evt;
    },
    [recordEvent]
  );

  return {
    status,
    cameraState,
    statusMessage,
    error,
    stream,
    lastFrame,
    calibratedPose,
    events,
    isFullscreen,
    attachVideoRef,
    startEngine,
    stopEngine,
    calibrateBaseline,
    enterFullscreen,
    simulateEvent,
  };
}
