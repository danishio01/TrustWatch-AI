import {
  aiEvaluationOutputSchema,
  LOW_CONFIDENCE_THRESHOLD,
  type AiEvaluationOutput,
} from "@/lib/validations/evaluation";
import {
  classifyGeminiError,
  extractJsonFromGeminiText,
  GeminiServiceError,
  getGeminiClient,
  getGeminiModelName,
  withGeminiTimeout,
} from "./client";

export interface EvaluateAnswerInput {
  questionPrompt: string;
  questionType: string;
  maxMarks: number;
  studentAnswer: string;
  rubricCriteria?: { name: string; marks: number }[];
  sampleAnswer?: string | null;
}

export async function evaluateDescriptiveAnswerWithGemini(
  input: EvaluateAnswerInput
): Promise<{
  output: AiEvaluationOutput;
  needsHumanReview: boolean;
  modelUsed: string;
}> {
  const trimmedAnswer = input.studentAnswer.trim();
  if (!trimmedAnswer) {
    const criteria =
      input.rubricCriteria && input.rubricCriteria.length > 0
        ? input.rubricCriteria
        : [{ name: "Overall Response", marks: input.maxMarks }];

    return {
      output: {
        suggestedMarks: 0,
        maxMarks: input.maxMarks,
        criteriaAssessment: criteria.map((c) => ({
          criterionName: c.name,
          maxMarks: c.marks,
          awardedMarks: 0,
          reasoning: "No response submitted by candidate.",
        })),
        explanation: "Candidate left this question blank.",
        missingConcepts: ["No answer provided"],
        strengths: [],
        weaknesses: ["Blank response"],
        confidence: 1,
      },
      needsHumanReview: false,
      modelUsed: "deterministic-blank",
    };
  }

  const ai = getGeminiClient();
  const model = getGeminiModelName();
  const criteria =
    input.rubricCriteria && input.rubricCriteria.length > 0
      ? input.rubricCriteria
      : [{ name: "Conceptual Accuracy & Explanation", marks: input.maxMarks }];

  const prompt = `You are a fair, rigorous academic evaluator.
Evaluate the student's ${input.questionType} answer based on semantic meaning and conceptual correctness, NOT mere keyword matching.
Strict rules:
1. Award partial marks fairly per criterion.
2. Base ALL strengths, weaknesses, and missingConcepts strictly on the student's actual text and the provided rubric/reference.
3. NEVER invent claims or evidence that do not appear in the student's answer or rubric.
4. Return ONLY valid JSON matching:
{
  "suggestedMarks": number,
  "maxMarks": ${input.maxMarks},
  "criteriaAssessment": [
    { "criterionName": "string", "maxMarks": number, "awardedMarks": number, "reasoning": "string" }
  ],
  "explanation": "string",
  "missingConcepts": ["string"],
  "strengths": ["string"],
  "weaknesses": ["string"],
  "confidence": number
}

Question (${input.maxMarks} marks):
${input.questionPrompt}

Evaluation Criteria:
${JSON.stringify(criteria)}

Reference / Sample Answer:
${input.sampleAnswer ?? "Not provided"}

Student's Answer:
"""
${trimmedAnswer.slice(0, 12000)}
"""`;

  let rawText: string | undefined;
  try {
    const response = await withGeminiTimeout(
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          temperature: 0.2,
        },
      }),
      45_000
    );
    rawText = response.text;
  } catch (err) {
    throw classifyGeminiError(err);
  }

  if (!rawText) {
    throw new GeminiServiceError(
      "GEMINI_PARSE_ERROR",
      "Gemini returned an empty evaluation response.",
      502
    );
  }

  const rawJson = extractJsonFromGeminiText(rawText) as Record<
    string,
    unknown
  >;

  // Defensive normalization so minor formatting quirks from Gemini do not cause raw Zod errors
  const rawSuggested = Number(rawJson?.suggestedMarks ?? 0);
  const clampedMarks = Number(
    Math.min(
      input.maxMarks,
      Math.max(0, Number.isFinite(rawSuggested) ? rawSuggested : 0)
    ).toFixed(2)
  );

  const rawCriteria = Array.isArray(rawJson?.criteriaAssessment)
    ? rawJson.criteriaAssessment
    : [];
  const normalizedCriteria =
    rawCriteria.length > 0
      ? rawCriteria.map((c: Record<string, unknown>, idx: number) => ({
          criterionName:
            typeof c?.criterionName === "string" && c.criterionName.trim()
              ? c.criterionName.trim()
              : (criteria[idx]?.name ?? `Criterion ${idx + 1}`),
          maxMarks: Math.max(
            0,
            Number(c?.maxMarks ?? criteria[idx]?.marks ?? input.maxMarks) || 0
          ),
          awardedMarks: Math.min(
            input.maxMarks,
            Math.max(0, Number(c?.awardedMarks ?? 0) || 0)
          ),
          reasoning:
            typeof c?.reasoning === "string" && c.reasoning.trim()
              ? c.reasoning.trim()
              : "Evaluated against rubric.",
        }))
      : [
          {
            criterionName: criteria[0]?.name ?? "Overall Response",
            maxMarks: input.maxMarks,
            awardedMarks: clampedMarks,
            reasoning:
              typeof rawJson?.explanation === "string" &&
              rawJson.explanation.trim()
                ? rawJson.explanation.trim()
                : "Evaluated against question prompt.",
          },
        ];

  const normalizedCandidate = {
    suggestedMarks: clampedMarks,
    maxMarks: input.maxMarks,
    criteriaAssessment: normalizedCriteria,
    explanation:
      typeof rawJson?.explanation === "string" &&
      rawJson.explanation.trim().length >= 5
        ? rawJson.explanation.trim()
        : "AI evaluation suggestion generated based on student response.",
    missingConcepts: Array.isArray(rawJson?.missingConcepts)
      ? rawJson.missingConcepts.map(String).filter(Boolean)
      : [],
    strengths: Array.isArray(rawJson?.strengths)
      ? rawJson.strengths.map(String).filter(Boolean)
      : [],
    weaknesses: Array.isArray(rawJson?.weaknesses)
      ? rawJson.weaknesses.map(String).filter(Boolean)
      : [],
    confidence: Math.min(
      1,
      Math.max(0, Number(rawJson?.confidence ?? 0.75) || 0.75)
    ),
  };

  const parsed = aiEvaluationOutputSchema.safeParse(normalizedCandidate);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new GeminiServiceError(
      "GEMINI_PARSE_ERROR",
      `Gemini evaluation output failed schema validation (${issue?.path.join(".") || "output"}): ${issue?.message ?? "invalid structure"}`,
      502
    );
  }

  const normalized: AiEvaluationOutput = parsed.data;

  return {
    output: normalized,
    needsHumanReview: normalized.confidence < LOW_CONFIDENCE_THRESHOLD,
    modelUsed: model,
  };
}
