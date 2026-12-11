import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  generatePaperRequestSchema,
  QUESTION_GEN_LIMITS,
} from "@/lib/validations/question-generation";
import {
  classifyGeminiError,
  extractJsonFromGeminiText,
  GeminiServiceError,
} from "@/lib/gemini/client";

const mockGenerateContent = vi.fn();

vi.mock("@google/genai", () => ({
  GoogleGenAI: vi.fn(() => ({
    models: {
      generateContent: mockGenerateContent,
    },
  })),
}));

import { evaluateDescriptiveAnswerWithGemini } from "@/lib/gemini/answer-evaluator";
import { generateQuestionsFromMaterial } from "@/lib/gemini/question-generator";

describe("Question Generation Validation & Gemini Integrations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GEMINI_API_KEY = "test-key-placeholder";
  });

  it("1. accepts topic shorter than 140 characters", () => {
    const res = generatePaperRequestSchema.safeParse({
      sourceType: "TEXT",
      sourceText: "A".repeat(50),
      subject: "Operating Systems",
      topic: "Deadlocks and Semaphores",
      questionCount: 5,
      questionTypes: ["MCQ"],
      totalMarks: 25,
    });
    expect(res.success).toBe(true);
  });

  it("2. accepts topic up to 300 chars and rejects >300 chars with field-specific limit message", () => {
    const ok220 = generatePaperRequestSchema.safeParse({
      sourceType: "TEXT",
      sourceText: "B".repeat(50),
      subject: "Computer Networks",
      topic: "T".repeat(220),
      questionCount: 5,
      questionTypes: ["MCQ"],
      totalMarks: 25,
    });
    expect(ok220.success).toBe(true);

    const tooLong = generatePaperRequestSchema.safeParse({
      sourceType: "TEXT",
      sourceText: "B".repeat(50),
      subject: "Computer Networks",
      topic: "T".repeat(QUESTION_GEN_LIMITS.topicMax + 1),
      questionCount: 5,
      questionTypes: ["MCQ"],
      totalMarks: 25,
    });
    expect(tooLong.success).toBe(false);
    if (!tooLong.success) {
      const topicIssue = tooLong.error.flatten().fieldErrors.topic?.[0] ?? "";
      expect(topicIssue).toContain("300");
      expect(topicIssue).toContain("Description");
    }
  });

  it("3. accepts long descriptions and long reference content", () => {
    const res = generatePaperRequestSchema.safeParse({
      sourceType: "TEXT",
      sourceText: "Reference study material content. ".repeat(1000),
      subject: "Distributed Systems",
      topic: "Consensus Protocols",
      description: "Detailed syllabus outline covering Paxos, Raft, and Byzantine fault tolerance. ".repeat(40),
      instructions: "Focus on scenario-based questions.",
      questionCount: 5,
      questionTypes: ["DESCRIPTIVE"],
      totalMarks: 50,
    });
    expect(res.success).toBe(true);
  });

  it("4. generates valid AI question paper even when Gemini wraps JSON in markdown fences", async () => {
    mockGenerateContent.mockResolvedValueOnce({
      text: `\`\`\`json
{
  "title": "OS Midterm",
  "subject": "Operating Systems",
  "topic": "Deadlocks and Resource Allocation",
  "questions": [
    {
      "type": "MCQ",
      "prompt": "Which condition is NOT required for deadlock?",
      "maxMarks": 5,
      "difficulty": "EASY",
      "explanation": "Preemption prevents deadlock.",
      "options": [
        { "label": "A", "text": "Mutual exclusion", "isCorrect": false },
        { "label": "B", "text": "Preemption", "isCorrect": true },
        { "label": "C", "text": "Hold and wait", "isCorrect": false },
        { "label": "D", "text": "Circular wait", "isCorrect": false }
      ]
    }
  ]
}
\`\`\``,
    });

    const parsed = generatePaperRequestSchema.parse({
      sourceType: "TEXT",
      sourceText: "Deadlock requires mutual exclusion, hold and wait, no preemption, and circular wait.",
      subject: "Operating Systems",
      topic: "Deadlocks",
      questionCount: 1,
      questionTypes: ["MCQ"],
      totalMarks: 5,
    });

    const result = await generateQuestionsFromMaterial(parsed.sourceText!, parsed);
    expect(result.payload.questions).toHaveLength(1);
    expect(result.payload.questions[0].id).toBeTruthy();
  });

  it("5. generates evaluation AI feedback for valid descriptive answer", async () => {
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        suggestedMarks: 8,
        maxMarks: 10,
        criteriaAssessment: [
          {
            criterionName: "Conceptual Accuracy",
            maxMarks: 10,
            awardedMarks: 8,
            reasoning: "Correctly states F = m * a.",
          },
        ],
        explanation: "Solid conceptual answer with clear formula.",
        missingConcepts: ["SI units"],
        strengths: ["Accurate formula"],
        weaknesses: ["Did not mention Newton unit"],
        confidence: 0.9,
      }),
    });

    const res = await evaluateDescriptiveAnswerWithGemini({
      questionPrompt: "State Newton's second law.",
      questionType: "DESCRIPTIVE",
      maxMarks: 10,
      studentAnswer: "Force equals mass times acceleration.",
    });

    expect(res.output.suggestedMarks).toBe(8);
    expect(res.needsHumanReview).toBe(false);
  });

  it("6. handles empty student answers deterministically without calling Gemini", async () => {
    const res = await evaluateDescriptiveAnswerWithGemini({
      questionPrompt: "Explain virtual memory.",
      questionType: "DESCRIPTIVE",
      maxMarks: 10,
      studentAnswer: "   ",
    });

    expect(mockGenerateContent).not.toHaveBeenCalled();
    expect(res.output.suggestedMarks).toBe(0);
    expect(res.modelUsed).toBe("deterministic-blank");
  });

  it("7. handles long descriptive answers safely", async () => {
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        suggestedMarks: 9,
        maxMarks: 10,
        criteriaAssessment: [],
        explanation: "Comprehensive long response.",
        missingConcepts: [],
        strengths: ["Thorough"],
        weaknesses: [],
        confidence: 0.85,
      }),
    });

    const longAnswer = "Virtual memory maps virtual addresses to physical frames. ".repeat(400);
    const res = await evaluateDescriptiveAnswerWithGemini({
      questionPrompt: "Explain virtual memory in detail.",
      questionType: "DESCRIPTIVE",
      maxMarks: 10,
      studentAnswer: longAnswer,
    });

    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    expect(res.output.suggestedMarks).toBe(9);
    expect(res.output.criteriaAssessment).toHaveLength(1);
  });

  it("8. classifies malformed Gemini JSON as GEMINI_PARSE_ERROR (not rate limit)", async () => {
    mockGenerateContent.mockResolvedValueOnce({
      text: "This is not valid JSON at all",
    });

    await expect(
      evaluateDescriptiveAnswerWithGemini({
        questionPrompt: "Explain paging.",
        questionType: "DESCRIPTIVE",
        maxMarks: 5,
        studentAnswer: "Paging divides memory into fixed blocks.",
      })
    ).rejects.toMatchObject({
      name: "GeminiServiceError",
      code: "GEMINI_PARSE_ERROR",
      statusCode: 502,
    });

    expect(() => extractJsonFromGeminiText("not-json")).toThrow(
      GeminiServiceError
    );
  });

  it("9. classifies 429 / RESOURCE_EXHAUSTED as GEMINI_RATE_LIMIT", async () => {
    mockGenerateContent.mockRejectedValueOnce({
      status: 429,
      message: "RESOURCE_EXHAUSTED: Quota exceeded",
    });

    await expect(
      evaluateDescriptiveAnswerWithGemini({
        questionPrompt: "Explain paging.",
        questionType: "DESCRIPTIVE",
        maxMarks: 5,
        studentAnswer: "Paging divides memory into fixed blocks.",
      })
    ).rejects.toMatchObject({
      code: "GEMINI_RATE_LIMIT",
      statusCode: 429,
    });
  });

  it("10. classifies network failures and auth errors accurately", () => {
    const netErr = classifyGeminiError(new Error("fetch failed: ECONNRESET"));
    expect(netErr.code).toBe("GEMINI_SERVICE_ERROR");
    expect(netErr.statusCode).toBe(502);

    const authErr = classifyGeminiError({
      status: 401,
      message: "API_KEY_INVALID",
    });
    expect(authErr.code).toBe("GEMINI_AUTH_ERROR");
    expect(authErr.statusCode).toBe(502);
  });
});
