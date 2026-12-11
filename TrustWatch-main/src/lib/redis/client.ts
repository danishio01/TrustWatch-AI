import "server-only";
import Redis from "ioredis";
import { getIoredisOptions } from "./config";

export const REALTIME_PUBSUB_CHANNEL = "trustwatch:realtime";

const globalForRedis = globalThis as unknown as {
  redisPub: Redis | undefined;
};

export function getRedisPublisher(): Redis | null {
  const url = process.env.REDIS_URL;
  if (!url) return null;

  if (!globalForRedis.redisPub) {
    globalForRedis.redisPub = new Redis(url, getIoredisOptions("publisher"));
    globalForRedis.redisPub.on("error", (err) => {
      console.warn("[Redis] Publisher warning:", err.message);
    });
  }

  return globalForRedis.redisPub;
}

export async function publishRealtimeMessage(
  payload: Record<string, unknown>
): Promise<void> {
  const pub = getRedisPublisher();
  if (!pub) return;
  try {
    await pub.publish(REALTIME_PUBSUB_CHANNEL, JSON.stringify(payload));
  } catch (err) {
    console.warn(
      "[Redis] Failed to publish realtime message:",
      err instanceof Error ? err.message : err
    );
  }
}
