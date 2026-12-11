import "dotenv/config";
import http from "node:http";
import path from "node:path";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import Redis from "ioredis";
import { jwtVerify } from "jose";
import { PrismaClient, AttemptStatus, EventSeverity, Prisma } from "@prisma/client";
import { proctoringEventSchema } from "../../src/lib/validations/proctoring";
import { calculateSuspicionScore } from "../../src/lib/proctoring/suspicion-scoring";
import { getIoredisOptions, getRedisUrl } from "../../src/lib/redis/config";

export function resolveRealtimePort(env: NodeJS.ProcessEnv = process.env): number {
  const configuredUrlPort = env.NEXT_PUBLIC_REALTIME_URL
    ? Number(new URL(env.NEXT_PUBLIC_REALTIME_URL).port)
    : 0;
  return Number(
    env.PORT || env.REALTIME_PORT || configuredUrlPort || 4000
  );
}

const APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3000";
const REALTIME_CHANNEL = "trustwatch:realtime";

function getSecretKey(): Uint8Array {
  const secret =
    process.env.REALTIME_TOKEN_SECRET || process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("REALTIME_TOKEN_SECRET must be set (min 16 chars).");
  }
  return new TextEncoder().encode(secret);
}

export interface StartRealtimeOptions {
  prisma?: PrismaClient;
  registerSignals?: boolean;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const RATE_BUCKET_PRUNE_THRESHOLD = 256;

function pruneExpiredRateBuckets(now: number): void {
  for (const [key, entry] of rateBuckets) {
    if (entry.resetAt <= now) {
      rateBuckets.delete(key);
    }
  }
}

export function allowIncident(attemptId: string, now = Date.now()): boolean {
  const cur = rateBuckets.get(attemptId);
  if (!cur || cur.resetAt <= now) {
    if (rateBuckets.size >= RATE_BUCKET_PRUNE_THRESHOLD) {
      pruneExpiredRateBuckets(now);
    }
    rateBuckets.set(attemptId, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (cur.count >= 60) return false;
  cur.count += 1;
  return true;
}

export function handleRealtimeHttpRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse
): void {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");
  const normalizedPath = pathname === "/" ? "/" : pathname.replace(/\/+$/, "");

  if (normalizedPath === "/" || normalizedPath === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", service: "trustwatch-realtime" }));
    return;
  }

  res.writeHead(404);
  res.end();
}

export async function startRealtimeServer(options?: StartRealtimeOptions) {
  const PORT = resolveRealtimePort();
  const REDIS_URL = getRedisUrl();
  const ownsPrisma = !options?.prisma;
  const prisma = options?.prisma ?? new PrismaClient();
  const registerSignals = options?.registerSignals ?? true;

  const httpServer = http.createServer(handleRealtimeHttpRequest);

  const allowedOrigins = new Set(
    [
      APP_BASE_URL,
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      ...(process.env.CORS_ORIGINS
        ? process.env.CORS_ORIGINS.split(",").map((s) => s.trim())
        : []),
    ].filter(Boolean)
  );

  const io = new Server(httpServer, {
    transports: ["websocket", "polling"],
    pingInterval: 20_000,
    pingTimeout: 15_000,
    cors: {
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        // Allow local/LAN dev origins when not in strict production
        if (
          process.env.NODE_ENV !== "production" &&
          /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?$/.test(
            origin
          )
        ) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} not allowed by Socket.IO CORS`));
      },
      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  const pubClient = new Redis(REDIS_URL, getIoredisOptions("subscriber"));
  const subClient = pubClient.duplicate();
  const bridgeSub = pubClient.duplicate();

  pubClient.on("error", (e) => console.error("[Realtime][Redis pubClient]", e.message));
  subClient.on("error", (e) => console.error("[Realtime][Redis subClient]", e.message));
  bridgeSub.on("error", (e) => console.error("[Realtime][Redis bridgeSub]", e.message));

  let shuttingDown = false;
  const shutdown = async (signal?: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(
      `[TrustWatch Realtime]${signal ? ` Received ${signal},` : ""} shutting down...`
    );
    rateBuckets.clear();
    await new Promise<void>((resolve) => io.close(() => resolve())).catch(
      () => {}
    );
    await new Promise<void>((resolve) => httpServer.close(() => resolve())).catch(
      () => {}
    );
    await Promise.allSettled([
      pubClient.quit(),
      subClient.quit(),
      bridgeSub.quit(),
      ...(ownsPrisma ? [prisma.$disconnect()] : []),
    ]);
  };

  try {
    io.adapter(createAdapter(pubClient, subClient));

    await bridgeSub.subscribe(REALTIME_CHANNEL);
  bridgeSub.on("message", (_channel, raw) => {
    try {
      const msg = JSON.parse(raw) as {
        type: string;
        examId?: string;
        attemptId?: string;
        attempt?: unknown;
        event?: unknown;
        suspicionScore?: unknown;
        intervention?: unknown;
        attemptStatus?: string;
      };

      if (msg.type === "ATTEMPT_STARTED" && msg.examId && msg.attempt) {
        io.to(`exam:${msg.examId}:monitors`).emit("monitoring:attempt-started", {
          attempt: msg.attempt,
        });
      } else if (msg.type === "ATTEMPT_SUBMITTED" && msg.examId && msg.attemptId) {
        io.to(`exam:${msg.examId}:monitors`).emit("monitoring:attempt-updated", {
          attemptId: msg.attemptId,
          attemptStatus: msg.attemptStatus,
        });
      } else if (msg.type === "INCIDENT_INGESTED" && msg.examId) {
        io.to(`exam:${msg.examId}:monitors`).emit("monitoring:incident", {
          attemptId: msg.attemptId,
          attemptSummary: msg.attempt,
          event: msg.event,
          suspicionScore: msg.suspicionScore,
        });
      } else if (msg.type === "INTERVENTION_ISSUED" && msg.attemptId) {
        io.to(`attempt:${msg.attemptId}`).emit("intervention:received", {
          intervention: msg.intervention,
          attemptStatus: msg.attemptStatus,
        });
        if (msg.examId) {
          io.to(`exam:${msg.examId}:monitors`).emit(
            "monitoring:intervention",
            {
              attemptId: msg.attemptId,
              intervention: msg.intervention,
              attemptStatus: msg.attemptStatus,
            }
          );
        }
      }
    } catch (err) {
      console.error("[Realtime bridge] Parse error:", err);
    }
  });

  // Authenticate every socket connection via signed JWT
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (typeof token !== "string" || !token) {
        return next(new Error("Authentication token required."));
      }
      const { payload } = await jwtVerify(token, getSecretKey());
      if (!payload.sub || !payload.role || !payload.examId) {
        return next(new Error("Invalid token claims."));
      }
      socket.data.userId = payload.sub;
      socket.data.role = String(payload.role);
      socket.data.examId = String(payload.examId);
      socket.data.attemptId = payload.attemptId
        ? String(payload.attemptId)
        : undefined;
      return next();
    } catch {
      return next(new Error("Unauthorized socket connection."));
    }
  });

  io.on("connection", async (socket) => {
    const { userId, role, examId, attemptId } = socket.data as {
      userId: string;
      role: string;
      examId: string;
      attemptId?: string;
    };

    const joinedRooms: string[] = [];
    if (role === "TEACHER") {
      const room = `exam:${examId}:monitors`;
      await socket.join(room);
      joinedRooms.push(room);
    } else if (role === "STUDENT" && attemptId) {
      const room = `attempt:${attemptId}`;
      await socket.join(room);
      joinedRooms.push(room);
    }

    socket.emit("connection:ready", {
      role,
      examId,
      attemptId: attemptId ?? null,
      rooms: joinedRooms,
      connectedAt: new Date().toISOString(),
    });

    socket.on(
      "incident:submit",
      async (
        rawPayload: unknown,
        ack?: (res: { ok: boolean; error?: string; deduplicated?: boolean }) => void
      ) => {
        try {
          if (role !== "STUDENT" || !attemptId) {
            ack?.({ ok: false, error: "Only authorized students may submit incidents." });
            return;
          }

          const parsed = proctoringEventSchema.safeParse(rawPayload);
          if (!parsed.success) {
            ack?.({ ok: false, error: "Invalid proctoring event payload." });
            return;
          }

          const input = parsed.data;
          if (input.attemptId !== attemptId) {
            ack?.({ ok: false, error: "Attempt ID mismatch." });
            return;
          }

          if (!allowIncident(attemptId)) {
            ack?.({ ok: false, error: "Incident rate limit exceeded." });
            return;
          }

          const attempt = await prisma.examinationAttempt.findUnique({
            where: { id: attemptId },
            select: {
              id: true,
              studentId: true,
              examinationId: true,
              status: true,
              student: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                  studentProfile: { select: { usn: true } },
                },
              },
            },
          });

          if (
            !attempt ||
            attempt.studentId !== userId ||
            (attempt.status !== AttemptStatus.IN_PROGRESS &&
              attempt.status !== AttemptStatus.PAUSED)
          ) {
            ack?.({ ok: false, error: "Attempt is not active." });
            return;
          }

          const existing = await prisma.proctoringEvent.findUnique({
            where: { clientEventId: input.eventId },
          });
          if (existing) {
            ack?.({ ok: true, deduplicated: true });
            return;
          }

          let createdEvent;
          try {
            createdEvent = await prisma.proctoringEvent.create({
              data: {
                attemptId: attempt.id,
                clientEventId: input.eventId,
                type: input.type,
                severity: input.severity as EventSeverity,
                durationMs: input.durationMs ?? null,
                confidence: input.confidence ?? null,
                metadata: {
                  ...input.metadata,
                  ...(input.isSimulated ? { isSimulated: true } : {}),
                },
                occurredAt: new Date(input.timestamp),
                serverReceivedAt: new Date(),
              },
            });
          } catch (err) {
            if (
              err instanceof Prisma.PrismaClientKnownRequestError &&
              err.code === "P2002"
            ) {
              ack?.({ ok: true, deduplicated: true });
              return;
            }
            throw err;
          }

          const allEvents = await prisma.proctoringEvent.findMany({
            where: { attemptId: attempt.id },
            select: {
              id: true,
              type: true,
              severity: true,
              durationMs: true,
              confidence: true,
              occurredAt: true,
            },
          });

          const computed = calculateSuspicionScore(allEvents);
          const [suspicionScore] = await prisma.$transaction([
            prisma.suspicionScore.upsert({
              where: { attemptId: attempt.id },
              update: {
                score: computed.score,
                riskLevel: computed.riskLevel,
                eventCount: computed.eventCount,
                algorithmVersion: computed.algorithmVersion,
                calculationDetails: computed.calculationDetails,
                lastEventAt: createdEvent.serverReceivedAt,
              },
              create: {
                attemptId: attempt.id,
                score: computed.score,
                riskLevel: computed.riskLevel,
                eventCount: computed.eventCount,
                algorithmVersion: computed.algorithmVersion,
                calculationDetails: computed.calculationDetails,
                lastEventAt: createdEvent.serverReceivedAt,
              },
            }),
            prisma.examinationAttempt.update({
              where: { id: attempt.id },
              data: { riskLevel: computed.riskLevel },
            }),
          ]);

          io.to(`exam:${attempt.examinationId}:monitors`).emit(
            "monitoring:incident",
            {
              attemptId: attempt.id,
              attemptSummary: {
                id: attempt.id,
                status: attempt.status,
                riskLevel: suspicionScore.riskLevel,
                student: attempt.student,
              },
              event: createdEvent,
              suspicionScore,
            }
          );

          ack?.({ ok: true, deduplicated: false });
        } catch (err) {
          console.error("[Socket] incident:submit error:", err);
          ack?.({ ok: false, error: "Server failed to process incident." });
        }
      }
    );

    socket.on(
      "proctoring:camera-status",
      (payload: { status?: string; detail?: string }) => {
        if (role !== "STUDENT" || !attemptId || !payload?.status) return;
        io.to(`exam:${examId}:monitors`).emit("monitoring:camera-status", {
          attemptId,
          cameraStatus: String(payload.status),
          detail: payload.detail ? String(payload.detail) : undefined,
          timestamp: new Date().toISOString(),
        });
      }
    );
  });

    await new Promise<void>((resolve, reject) => {
      const onError = (err: Error) => {
        httpServer.off("listening", onListening);
        reject(err);
      };
      const onListening = () => {
        httpServer.off("error", onError);
        console.log(`[TrustWatch Realtime] Socket.IO listening on port ${PORT}`);
        resolve();
      };
      httpServer.once("error", onError);
      httpServer.once("listening", onListening);
      httpServer.listen(PORT, "0.0.0.0");
    });
  } catch (err) {
    await shutdown("STARTUP_FAILURE");
    throw err;
  }

  if (registerSignals) {
    process.on("SIGINT", () => {
      void shutdown("SIGINT").then(() => process.exit(0));
    });
    process.on("SIGTERM", () => {
      void shutdown("SIGTERM").then(() => process.exit(0));
    });
  }

  return { io, httpServer, shutdown };
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const isDirectRealtimeRun =
  entryPath.endsWith(path.join("services", "realtime", "server.ts")) ||
  entryPath.endsWith(path.join("services", "realtime", "server.js"));

if (isDirectRealtimeRun) {
  startRealtimeServer({ registerSignals: true }).catch((err) => {
    console.error("[TrustWatch Realtime] Fatal startup error:", err);
    process.exit(1);
  });
}
