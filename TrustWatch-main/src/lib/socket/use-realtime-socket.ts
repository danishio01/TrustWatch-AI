"use client";

import * as React from "react";
import { io, type Socket } from "socket.io-client";

export type RealtimeConnectionState =
  | "CONNECTING"
  | "CONNECTED"
  | "RECONNECTING"
  | "DISCONNECTED"
  | "CONNECTION_FAILED"
  | "AUTHENTICATION_FAILED";

interface UseRealtimeSocketOptions {
  enabled: boolean;
  examId: string;
  attemptId?: string;
  onSocketReady?: (socket: Socket) => void;
  onConnectSync?: () => void;
}

export function useRealtimeSocket({
  enabled,
  examId,
  attemptId,
  onSocketReady,
  onConnectSync,
}: UseRealtimeSocketOptions) {
  const [connectionState, setConnectionState] =
    React.useState<RealtimeConnectionState>("DISCONNECTED");
  const [connectionError, setConnectionError] = React.useState<string | null>(
    null
  );
  const socketRef = React.useRef<Socket | null>(null);
  const onSocketReadyRef = React.useRef(onSocketReady);
  const onConnectSyncRef = React.useRef(onConnectSync);

  React.useEffect(() => {
    onSocketReadyRef.current = onSocketReady;
  }, [onSocketReady]);

  React.useEffect(() => {
    onConnectSyncRef.current = onConnectSync;
  }, [onConnectSync]);

  React.useEffect(() => {
    if (!enabled || !examId) {
      return;
    }

    let active = true;
    let socket: Socket | null = null;

    const fetchFreshToken = async () => {
      const res = await fetch("/api/realtime/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examId,
          ...(attemptId ? { attemptId } : {}),
        }),
      });
      if (res.status === 401 || res.status === 403) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        const authErr = new Error(
          data.error ?? "Authentication failed for realtime channel."
        );
        authErr.name = "RealtimeAuthError";
        throw authErr;
      }
      if (!res.ok) {
        throw new Error("Failed to acquire realtime session token.");
      }
      return (await res.json()) as { token: string; url: string };
    };

    Promise.resolve().then(() => {
      if (active) {
        setConnectionState("CONNECTING");
        setConnectionError(null);
      }
    });

    fetchFreshToken()
      .then(({ token, url }) => {
        if (!active) return;

        // Match browser hostname if NEXT_PUBLIC_REALTIME_URL uses localhost while user opened 127.0.0.1
        let targetUrl = url;
        if (typeof window !== "undefined") {
          try {
            const parsed = new URL(url);
            if (
              parsed.hostname === "localhost" &&
              window.location.hostname === "127.0.0.1"
            ) {
              parsed.hostname = "127.0.0.1";
              targetUrl = parsed.toString().replace(/\/$/, "");
            }
          } catch {
            // Keep configured URL
          }
        }

        let currentToken = token;

        socket = io(targetUrl, {
          transports: ["websocket", "polling"],
          auth: (cb) => {
            cb({ token: currentToken });
          },
          timeout: 10_000,
          reconnection: true,
          reconnectionAttempts: 15,
          reconnectionDelay: 1_000,
          reconnectionDelayMax: 5_000,
        });

        socketRef.current = socket;
        onSocketReadyRef.current?.(socket);

        socket.on("connection:ready", () => {
          if (!active) return;
          setConnectionState("CONNECTED");
          setConnectionError(null);
          onConnectSyncRef.current?.();
        });

        // Fallback if server connected before custom ready listener registered
        socket.on("connect", () => {
          if (!active) return;
          setConnectionError(null);
        });

        socket.on("disconnect", (reason) => {
          if (!active) return;
          if (reason === "io server disconnect" || reason === "io client disconnect") {
            setConnectionState("DISCONNECTED");
          } else {
            setConnectionState("RECONNECTING");
          }
        });

        socket.io.on("reconnect_attempt", () => {
          if (!active) return;
          setConnectionState("RECONNECTING");
          // Refresh JWT before next handshake so expired tokens never loop
          fetchFreshToken()
            .then((fresh) => {
              currentToken = fresh.token;
            })
            .catch((err) => {
              if (!active) return;
              if (err instanceof Error && err.name === "RealtimeAuthError") {
                setConnectionState("AUTHENTICATION_FAILED");
                setConnectionError(err.message);
                socket?.disconnect();
              }
            });
        });

        socket.io.on("reconnect_failed", () => {
          if (!active) return;
          setConnectionState("CONNECTION_FAILED");
          setConnectionError("Unable to reach realtime service after retries.");
        });

        socket.on("connect_error", (err) => {
          if (!active) return;
          const msg = err?.message ?? "Socket connection error.";
          if (/unauthorized|token|claim|auth/i.test(msg)) {
            setConnectionState("AUTHENTICATION_FAILED");
            setConnectionError(msg);
          } else {
            setConnectionState("RECONNECTING");
            setConnectionError(msg);
          }
        });
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof Error && err.name === "RealtimeAuthError") {
          setConnectionState("AUTHENTICATION_FAILED");
          setConnectionError(err.message);
        } else {
          setConnectionState("CONNECTION_FAILED");
          setConnectionError(
            err instanceof Error ? err.message : "Realtime initialization failed."
          );
        }
      });

    return () => {
      active = false;
      if (socket) {
        socket.removeAllListeners();
        socket.io.removeAllListeners();
        socket.disconnect();
      }
      socketRef.current = null;
      setConnectionState("DISCONNECTED");
    };
  }, [enabled, examId, attemptId]);

  const effectiveState: RealtimeConnectionState =
    !enabled || !examId ? "DISCONNECTED" : connectionState;

  return {
    socketRef,
    connectionState: effectiveState,
    connectionError: !enabled || !examId ? null : connectionError,
    isConnected: effectiveState === "CONNECTED",
  };
}
