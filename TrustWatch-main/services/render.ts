import "dotenv/config";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { startRealtimeServer } from "./realtime/server";
import { startWorkers } from "../workers/index";

export function createShutdownCoordinator(
  tasks: Array<() => Promise<unknown>>
) {
  let promise: Promise<void> | null = null;
  return async (signal?: string) => {
    if (promise) return promise;
    promise = (async () => {
      console.log(
        `[TrustWatch Render]${signal ? ` Received ${signal},` : ""} shutting down all services...`
      );
      await Promise.allSettled(tasks.map((fn) => fn()));
    })();
    return promise;
  };
}

export async function startRenderService() {
  const prisma = new PrismaClient();
  let realtime: Awaited<ReturnType<typeof startRealtimeServer>> | null = null;
  let workers: Awaited<ReturnType<typeof startWorkers>> | null = null;

  const shutdown = createShutdownCoordinator([
    async () => {
      if (realtime) await realtime.shutdown();
    },
    async () => {
      if (workers) await workers.shutdown();
    },
    async () => {
      await prisma.$disconnect();
    },
  ]);

  try {
    realtime = await startRealtimeServer({ prisma, registerSignals: false });
    workers = await startWorkers({ prisma, registerSignals: false });

    // If a worker fails fatally or disconnects permanently at top level, keep coordinated shutdown ready
    const handleSignal = (signal: string) => {
      void shutdown(signal).then(() => process.exit(0));
    };

    process.on("SIGINT", () => handleSignal("SIGINT"));
    process.on("SIGTERM", () => handleSignal("SIGTERM"));

    console.log(
      "[TrustWatch Render] Combined Socket.IO + BullMQ worker service is running."
    );
    return { realtime, workers, prisma, shutdown };
  } catch (err) {
    console.error("[TrustWatch Render] Fatal startup error:", err);
    await shutdown("STARTUP_FAILURE");
    process.exit(1);
  }
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const isDirectRenderRun =
  entryPath.endsWith(path.join("services", "render.ts")) ||
  entryPath.endsWith(path.join("services", "render.js"));

if (isDirectRenderRun) {
  void startRenderService();
}
