import type { RedisOptions } from "ioredis";

/**
 * Resolves REDIS_URL safely.
 * In production, a missing REDIS_URL fails fast instead of falling back to localhost.
 */
export function getRedisUrl(): string {
  const url = process.env.REDIS_URL?.trim();
  if (url) {
    return url;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "REDIS_URL environment variable is required in production."
    );
  }
  return "redis://localhost:6379";
}

/**
 * Returns BullMQ connection options tailored for serverless producers vs persistent workers.
 * ioredis automatically enables TLS when given a rediss:// URL.
 */
export function getBullMqConnectionOptions(role: "producer" | "worker") {
  return {
    url: getRedisUrl(),
    maxRetriesPerRequest: role === "producer" ? 2 : null,
    enableReadyCheck: false,
  };
}

/**
 * Returns ioredis options for standalone publisher/subscriber clients.
 */
export function getIoredisOptions(
  role: "publisher" | "subscriber"
): RedisOptions {
  return {
    maxRetriesPerRequest: role === "publisher" ? 2 : null,
    enableReadyCheck: false,
    ...(role === "publisher" ? { lazyConnect: true } : {}),
  };
}
