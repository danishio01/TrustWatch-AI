import { describe, expect, it } from "vitest";
import { aiEvaluationOutputSchema } from "@/lib/validations/evaluation";
import { proctoringEventSchema } from "@/lib/validations/proctoring";
import { isPdfBuffer } from "@/lib/storage/private-files";

describe("AI Output Validation, Proctoring Schemas & File Security", () => {
  it("validates structured Gemini evaluation output", () => {
    const valid = aiEvaluationOutputSchema.safeParse({
      suggestedMarks: 8,
      maxMarks: 10,
      criteriaAssessment: [
        {
          criterionName: "Algorithmic correctness",
          maxMarks: 10,
          awardedMarks: 8,
          reasoning: "Correctly explains edge relaxation.",
        },
      ],
      explanation: "Strong answer covering core concepts.",
      missingConcepts: ["Space complexity"],
      strengths: ["Clear explanation"],
      weaknesses: ["Brief on complexity"],
      confidence: 0.88,
    });
    expect(valid.success).toBe(true);

    const invalid = aiEvaluationOutputSchema.safeParse({
      suggestedMarks: -2,
      maxMarks: 10,
      criteriaAssessment: [],
      explanation: "ok",
      confidence: 1.5,
    });
    expect(invalid.success).toBe(false);
  });

  it("validates proctoring event telemetry payload", () => {
    const ok = proctoringEventSchema.safeParse({
      eventId: "evt-uuid-1234",
      attemptId: "att-123",
      type: "FACE_ABSENT",
      timestamp: new Date().toISOString(),
      severity: "MEDIUM",
      durationMs: 5000,
      confidence: 0.9,
      metadata: { faceCount: 0 },
    });
    expect(ok.success).toBe(true);
  });

  it("verifies PDF magic bytes", () => {
    expect(isPdfBuffer(Buffer.from("%PDF-1.7\n..."))).toBe(true);
    expect(isPdfBuffer(Buffer.from("<html>not a pdf</html>"))).toBe(false);
    expect(isPdfBuffer(Buffer.from("abc"))).toBe(false);
  });
});
