import { describe, expect, it } from "vitest";
import {
  calculateSuspicionScore,
  mapScoreToPriorityTier,
  SUSPICION_ALGORITHM_VERSION,
} from "@/lib/proctoring/suspicion-scoring";

describe("Suspicion Scoring Algorithm", () => {
  it("returns 0 NORMAL for empty events", () => {
    const res = calculateSuspicionScore([]);
    expect(res.score).toBe(0);
    expect(res.riskLevel).toBe("NORMAL");
    expect(res.eventCount).toBe(0);
    expect(res.algorithmVersion).toBe(SUSPICION_ALGORITHM_VERSION);
  });

  it("maps score boundaries to exact priority tiers", () => {
    expect(mapScoreToPriorityTier(0)).toBe("NORMAL");
    expect(mapScoreToPriorityTier(14)).toBe("NORMAL");
    expect(mapScoreToPriorityTier(15)).toBe("LOW");
    expect(mapScoreToPriorityTier(34)).toBe("LOW");
    expect(mapScoreToPriorityTier(35)).toBe("MEDIUM");
    expect(mapScoreToPriorityTier(59)).toBe("MEDIUM");
    expect(mapScoreToPriorityTier(60)).toBe("HIGH");
    expect(mapScoreToPriorityTier(79)).toBe("HIGH");
    expect(mapScoreToPriorityTier(80)).toBe("CRITICAL");
    expect(mapScoreToPriorityTier(100)).toBe("CRITICAL");
  });

  it("applies sub-linear frequency scaling and exponential time decay", () => {
    const now = new Date("2026-11-29T12:00:00Z");
    const recent = new Date("2026-11-29T12:00:00Z");
    const halfLifeAgo = new Date("2026-11-29T11:45:00Z"); // 15 min ago

    const recentRes = calculateSuspicionScore(
      [
        {
          id: "e1",
          type: "FACE_ABSENT",
          severity: "MEDIUM",
          durationMs: 5000,
          confidence: 0.9,
          occurredAt: recent,
        },
      ],
      now
    );

    const oldRes = calculateSuspicionScore(
      [
        {
          id: "e1",
          type: "FACE_ABSENT",
          severity: "MEDIUM",
          durationMs: 5000,
          confidence: 0.9,
          occurredAt: halfLifeAgo,
        },
      ],
      now
    );

    expect(oldRes.score).toBeCloseTo(recentRes.score * 0.5, 0);

    // Repeated events of the same type have diminishing marginal contribution
    const twoEvents = calculateSuspicionScore(
      [
        {
          id: "e1",
          type: "FACE_ABSENT",
          severity: "MEDIUM",
          durationMs: 5000,
          confidence: 0.9,
          occurredAt: recent,
        },
        {
          id: "e2",
          type: "FACE_ABSENT",
          severity: "MEDIUM",
          durationMs: 5000,
          confidence: 0.9,
          occurredAt: recent,
        },
      ],
      now
    );
    expect(twoEvents.score).toBeLessThan(recentRes.score * 2);
  });

  it("clamps maximum suspicion score at 100", () => {
    const now = new Date();
    const events = Array.from({ length: 15 }, (_, i) => ({
      id: `evt-${i}`,
      type: "MULTIPLE_FACES",
      severity: "CRITICAL" as const,
      durationMs: 20_000,
      confidence: 1,
      occurredAt: now,
    }));

    const res = calculateSuspicionScore(events, now);
    expect(res.score).toBe(100);
    expect(res.riskLevel).toBe("CRITICAL");
  });
});
