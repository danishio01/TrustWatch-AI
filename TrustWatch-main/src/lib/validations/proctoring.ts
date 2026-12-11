import { z } from "zod";
import { PROCTORING_EVENT_TYPES } from "@/features/proctoring/types";

export const proctoringEventSchema = z.object({
  eventId: z.string().min(1),
  attemptId: z.string().min(1),
  type: z.enum(PROCTORING_EVENT_TYPES),
  timestamp: z.string().datetime(),
  durationMs: z.number().nonnegative().optional(),
  confidence: z.number().min(0).max(1).optional(),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
  isSimulated: z.boolean().optional(),
  metadata: z.record(
    z.string(),
    z.union([z.string(), z.number(), z.boolean(), z.null()])
  ),
});

export const proctoringBatchSchema = z.object({
  attemptId: z.string().min(1),
  events: z.array(proctoringEventSchema).min(1).max(50),
});

export type ProctoringEventDTO = z.infer<typeof proctoringEventSchema>;
