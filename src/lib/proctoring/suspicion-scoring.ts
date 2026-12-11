import type { EventSeverity, RiskLevel } from "@prisma/client";

export const SUSPICION_ALGORITHM_VERSION = "v1.0.0";

export const SUSPICION_CONFIG = {
  version: SUSPICION_ALGORITHM_VERSION,
  halfLifeMinutes: 15,
  maxScore: 100,
  severityWeights: {
    LOW: 4,
    MEDIUM: 10,
    HIGH: 18,
    CRITICAL: 28,
  } satisfies Record<EventSeverity, number>,
  typeMultipliers: {
    MULTIPLE_FACES: 1.35,
    FORBIDDEN_OBJECT: 1.25,
    CAMERA_INTERRUPTED: 1.2,
    TAB_SWITCH: 1.15,
    FULLSCREEN_EXIT: 1.1,
    FACE_ABSENT: 1.0,
    GAZE_DEVIATION: 0.85,
    HEAD_POSE_DEVIATION: 0.7,
    WINDOW_BLUR: 0.5,
  } as Record<string, number>,
  tierThresholds: {
    NORMAL_MAX: 14,
    LOW_MAX: 34,
    MEDIUM_MAX: 59,
    HIGH_MAX: 79,
  },
} as const;

export interface ScorableEvent {
  id: string;
  type: string;
  severity: EventSeverity;
  durationMs: number | null;
  confidence: number | null;
  occurredAt: Date;
}

export interface SuspicionCalculationResult {
  score: number;
  riskLevel: RiskLevel;
  eventCount: number;
  algorithmVersion: string;
  calculationDetails: {
    algorithmVersion: string;
    evaluatedAt: string;
    halfLifeMinutes: number;
    byTypeCounts: Record<string, number>;
    rawSum: number;
    clampedScore: number;
    tierNote: string;
  };
}

export function mapScoreToPriorityTier(score: number): RiskLevel {
  if (score <= SUSPICION_CONFIG.tierThresholds.NORMAL_MAX) return "NORMAL";
  if (score <= SUSPICION_CONFIG.tierThresholds.LOW_MAX) return "LOW";
  if (score <= SUSPICION_CONFIG.tierThresholds.MEDIUM_MAX) return "MEDIUM";
  if (score <= SUSPICION_CONFIG.tierThresholds.HIGH_MAX) return "HIGH";
  return "CRITICAL";
}

/**
 * Computes an explainable 0-100 suspicion priority score from an attempt's
 * deduplicated proctoring events using severity, event-type, duration,
 * reliability, sub-linear frequency scaling, and exponential time decay.
 *
 * Priority tiers indicate investigation priority only, never proof of misconduct.
 */
export function calculateSuspicionScore(
  events: ScorableEvent[],
  now = new Date()
): SuspicionCalculationResult {
  const byTypeCounts: Record<string, number> = {};
  let rawSum = 0;

  // Sort chronologically so frequency diminishing returns apply in order
  const ordered = [...events].sort(
    (a, b) => a.occurredAt.getTime() - b.occurredAt.getTime()
  );

  for (const evt of ordered) {
    const priorOfType = byTypeCounts[evt.type] ?? 0;
    byTypeCounts[evt.type] = priorOfType + 1;

    const baseWeight = SUSPICION_CONFIG.severityWeights[evt.severity] ?? 4;
    const typeMultiplier = SUSPICION_CONFIG.typeMultipliers[evt.type] ?? 1.0;

    // Duration factor: up to +60% for sustained events >= 15s
    const durationFactor =
      1 + Math.min(0.6, Math.max(0, evt.durationMs ?? 0) / 15_000);

    // Confidence factor: 0.50 base + up to 0.50 from detector confidence
    const conf = Math.min(1, Math.max(0, evt.confidence ?? 0.85));
    const reliabilityFactor = 0.5 + 0.5 * conf;

    // Sub-linear frequency scaling: prevents linear explosion from repeated detections
    const frequencyFactor = 1 / (1 + 0.25 * priorOfType);

    // Exponential time decay
    const ageMinutes = Math.max(
      0,
      (now.getTime() - evt.occurredAt.getTime()) / 60_000
    );
    const decayFactor = Math.pow(
      0.5,
      ageMinutes / SUSPICION_CONFIG.halfLifeMinutes
    );

    const contribution =
      baseWeight *
      typeMultiplier *
      durationFactor *
      reliabilityFactor *
      frequencyFactor *
      decayFactor;

    rawSum += contribution;
  }

  const clampedScore = Number(
    Math.min(SUSPICION_CONFIG.maxScore, Math.max(0, rawSum)).toFixed(1)
  );
  const riskLevel = mapScoreToPriorityTier(clampedScore);

  return {
    score: clampedScore,
    riskLevel,
    eventCount: events.length,
    algorithmVersion: SUSPICION_ALGORITHM_VERSION,
    calculationDetails: {
      algorithmVersion: SUSPICION_ALGORITHM_VERSION,
      evaluatedAt: now.toISOString(),
      halfLifeMinutes: SUSPICION_CONFIG.halfLifeMinutes,
      byTypeCounts,
      rawSum: Number(rawSum.toFixed(2)),
      clampedScore,
      tierNote:
        "Priority tier indicates investigation priority only, not proof of misconduct.",
    },
  };
}
