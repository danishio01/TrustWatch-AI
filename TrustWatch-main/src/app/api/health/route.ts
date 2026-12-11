import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getRedisPublisher } from "@/lib/redis/client";

export async function GET() {
  const checks: { database: "ok" | "error"; redis: "ok" | "skipped" | "error" } = {
    database: "error",
    redis: "skipped",
  };

  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.database = "ok";
  } catch {
    checks.database = "error";
  }

  const redis = getRedisPublisher();
  if (redis) {
    try {
      const pong = await redis.ping();
      checks.redis = pong === "PONG" ? "ok" : "error";
    } catch {
      checks.redis = "error";
    }
  }

  const healthy =
    checks.database === "ok" &&
    (checks.redis === "ok" || checks.redis === "skipped");

  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      service: "trustwatch-web",
      timestamp: new Date().toISOString(),
      checks,
    },
    { status: healthy ? 200 : 503 }
  );
}
