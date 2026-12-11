import crypto from "node:crypto";
import {
  generatedPaperPayloadSchema,
  generatedQuestionSchema,
  type GeneratePaperRequest,
  type GeneratedPaperPayload,
  type GeneratedQuestion,
} from "@/lib/validations/question-generation";
import {
  classifyGeminiError,
  extractJsonFromGeminiText,
  GeminiServiceError,
  getGeminiClient,
  getGeminiModelName,
  withGeminiTimeout,
} from "./client";

export { getGeminiModelName };

export async function generateQuestionsFromMaterial(
  materialText: string,
  config: GeneratePaperRequest
): Promise<{ payload: GeneratedPaperPayload; modelUsed: string }> {
  const ai = getGeminiClient();
  const model = getGeminiModelName();
  const excerpt = materialText.slice(0, 50_000);

  const systemPrompt = `You are an expert academic assessment author.
Generate a structured examination question paper grounded strictly in the provided study material.
Return ONLY valid JSON matching this exact schema:
{
  "title": "string",
  "subject": "string",
  "topic": "string",
  "questions": [
    {
      "type": "MCQ" | "MULTI_SELECT" | "SHORT_ANSWER" | "DESCRIPTIVE",
      "prompt": "string",
      "maxMarks": number,
      "difficulty": "EASY" | "MEDIUM" | "HARD",
      "explanation": "string",
      "options": [
        { "label": "A", "text": "string", "isCorrect": boolean }
      ],
      "rubric": {
        "criteria": [{ "name": "string", "marks": number }],
        "sampleAnswer": "string"
      }
    }
  ]
}
Rules:
- For MCQ: include 4 options (A-D) with exactly 1 isCorrect: true, and omit rubric.
- For MULTI_SELECT: include 4 options (A-D) with at least 1 isCorrect: true, and omit rubric.
- For SHORT_ANSWER and DESCRIPTIVE: omit options, and include rubric with criteria marks summing to maxMarks.
- Generate all questions, options, and rubrics in ${config.language ?? "English"}.
- ${config.marksPerQuestion ? `Each question should carry ${config.marksPerQuestion} marks.` : `Ensure total marks across all questions sum to approximately ${config.totalMarks}.`}
- Ground every question strictly in the provided material; do not invent unsupported facts.`;

  const userPrompt = `Configuration:
- Subject: ${config.subject}
- Topic: ${config.topic}
- Description / Context: ${config.description ?? "None"}
- Difficulty: ${config.difficulty}
- Language: ${config.language ?? "English"}
- Number of questions: ${config.questionCount}
- Allowed question types: ${config.questionTypes.join(", ")}
- Target total marks: ${config.totalMarks}
- Additional instructions: ${config.instructions ?? "None"}

Study Material Excerpt:
"""
${excerpt}
"""`;

  let rawText: string | undefined;
  try {
    const response = await withGeminiTimeout(
      ai.models.generateContent({
        model,
        contents: `${systemPrompt}\n\n${userPrompt}`,
        config: {
          responseMimeType: "application/json",
          temperature: 0.4,
        },
      }),
      60_000
    );
    rawText = response.text;
  } catch (err) {
    throw classifyGeminiError(err);
  }

  if (!rawText) {
    throw new GeminiServiceError(
      "GEMINI_PARSE_ERROR",
      "Gemini returned an empty response.",
      502
    );
  }

  const parsedJson = extractJsonFromGeminiText(rawText);
  const validated = generatedPaperPayloadSchema.safeParse(parsedJson);
  if (!validated.success) {
    const issue = validated.error.issues[0];
    throw new GeminiServiceError(
      "GEMINI_PARSE_ERROR",
      `Gemini output failed schema validation (${issue?.path.join(".") || "payload"}): ${issue?.message ?? "invalid structure"}`,
      502
    );
  }

  const normalizedQuestions = validated.data.questions.map((q) => ({
    ...q,
    id: q.id ?? crypto.randomUUID(),
  }));

  return {
    payload: {
      ...validated.data,
      questions: normalizedQuestions,
    },
    modelUsed: model,
  };
}

export async function regenerateSingleQuestion(
  materialText: string,
  config: GeneratePaperRequest,
  existingQuestion: GeneratedQuestion
): Promise<GeneratedQuestion> {
  const ai = getGeminiClient();
  const model = getGeminiModelName();
  const excerpt = materialText.slice(0, 30_000);

  const prompt = `Generate ONE replacement ${existingQuestion.type} question (${existingQuestion.maxMarks} marks, ${existingQuestion.difficulty} difficulty) on ${config.subject} - ${config.topic}, distinct from: "${existingQuestion.prompt}".
Return ONLY valid JSON matching:
{
  "type": "${existingQuestion.type}",
  "prompt": "string",
  "maxMarks": ${existingQuestion.maxMarks},
  "difficulty": "${existingQuestion.difficulty}",
  "explanation": "string",
  "options": [{ "label": "A", "text": "string", "isCorrect": boolean }],
  "rubric": { "criteria": [{ "name": "string", "marks": number }], "sampleAnswer": "string" }
}
Study Material:
"""
${excerpt}
"""`;

  let rawText: string | undefined;
  try {
    const response = await withGeminiTimeout(
      ai.models.generateContent({
        model,
        contents: prompt,
        config: { responseMimeType: "application/json", temperature: 0.6 },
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
      "Empty response from Gemini.",
      502
    );
  }
  const json = extractJsonFromGeminiText(rawText);
  const parsed = generatedQuestionSchema.safeParse(json);
  if (!parsed.success) {
    throw new GeminiServiceError(
      "GEMINI_PARSE_ERROR",
      `Regenerated question failed schema validation: ${parsed.error.issues[0]?.message ?? "invalid format"}`,
      502
    );
  }
  return { ...parsed.data, id: existingQuestion.id ?? crypto.randomUUID() };
}
