import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  allowIncident,
  handleRealtimeHttpRequest,
  resolveRealtimePort,
} from "../../services/realtime/server";
import { createShutdownCoordinator } from "../../services/render";

describe("Render Combined Startup & Port Resolution", () => {
  it("resolves port in order: PORT -> REALTIME_PORT -> URL port -> 4000", () => {
    expect(
      resolveRealtimePort({
        NODE_ENV: "production",
        PORT: "10000",
        REALTIME_PORT: "4001",
        NEXT_PUBLIC_REALTIME_URL: "https://rt.example.com:5000",
      })
    ).toBe(10000);

    expect(
      resolveRealtimePort({
        NODE_ENV: "production",
        REALTIME_PORT: "4001",
        NEXT_PUBLIC_REALTIME_URL: "https://rt.example.com:5000",
      })
    ).toBe(4001);

    expect(
      resolveRealtimePort({
        NODE_ENV: "production",
        NEXT_PUBLIC_REALTIME_URL: "https://rt.example.com:5000",
      })
    ).toBe(5000);

    expect(
      resolveRealtimePort({
        NODE_ENV: "production",
        NEXT_PUBLIC_REALTIME_URL: "https://trustwatch-rt.onrender.com",
      })
    ).toBe(4000);
  });

  it("executes coordinated shutdown only once when triggered concurrently", async () => {
    const closeRealtime = vi.fn().mockResolvedValue(undefined);
    const closeWorkers = vi.fn().mockResolvedValue(undefined);
    const disconnectPrisma = vi.fn().mockResolvedValue(undefined);

    const shutdown = createShutdownCoordinator([
      closeRealtime,
      closeWorkers,
      disconnectPrisma,
    ]);

    await Promise.all([shutdown("SIGTERM"), shutdown("SIGINT")]);

    expect(closeRealtime).toHaveBeenCalledTimes(1);
    expect(closeWorkers).toHaveBeenCalledTimes(1);
    expect(disconnectPrisma).toHaveBeenCalledTimes(1);
  });

  it("enforces 60 incidents per minute and prunes expired rate buckets", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 60; i++) {
      expect(allowIncident("attempt-limit", t0)).toBe(true);
    }
    expect(allowIncident("attempt-limit", t0)).toBe(false);
    // Resets after 60s window
    expect(allowIncident("attempt-limit", t0 + 60_000)).toBe(true);

    // Populate >256 expired buckets and verify pruning keeps them bounded
    for (let i = 0; i < 300; i++) {
      expect(allowIncident(`stale-${i}`, t0)).toBe(true);
    }
    expect(allowIncident("fresh-after-prune", t0 + 61_000)).toBe(true);
  });

  it("serves 200 on / and /health variants, 404 on unknown paths, and binds 0.0.0.0", () => {
    const invokeRoute = (url: string) => {
      let statusCode = 0;
      let headers: Record<string, string> | undefined;
      let body = "";

      const req = { url, method: "GET" } as http.IncomingMessage;
      const res = {
        writeHead: (code: number, hdrs?: Record<string, string>) => {
          statusCode = code;
          headers = hdrs;
          return res;
        },
        end: (chunk?: string) => {
          if (chunk) body += chunk;
          return res;
        },
      } as unknown as http.ServerResponse;

      handleRealtimeHttpRequest(req, res);
      return { statusCode, headers, body };
    };

    for (const route of ["/", "/health", "/health?utm_source=test", "/health/"]) {
      const result = invokeRoute(route);
      expect(result.statusCode).toBe(200);
      expect(result.headers?.["Content-Type"]).toBe("application/json");
      expect(JSON.parse(result.body)).toEqual({
        status: "ok",
        service: "trustwatch-realtime",
      });
    }

    const notFound = invokeRoute("/unknown-route");
    expect(notFound.statusCode).toBe(404);

    const serverSource = fs.readFileSync(
      path.resolve(__dirname, "../../services/realtime/server.ts"),
      "utf8"
    );
    expect(serverSource).toContain('httpServer.listen(PORT, "0.0.0.0")');
  });
});
