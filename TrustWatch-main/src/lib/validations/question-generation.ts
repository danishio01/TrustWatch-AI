import { z } from "zod";

/**
 * Field responsibilities for AI question-paper generation:
 * - subject: Course or subject name (2..150 chars)
 * - topic: Concise topic title or module name (2..300 chars)
 * - description: Optional longer syllabus outline or explanatory context (<= 5,000 chars)
 * - instructions: Optional generation directives (<= 4,000 chars)
 * - sourceText: Optional reference study material (30..60,000 chars when TEXT/HYBRID)
 */
export const QUESTION_GEN_LIMITS = {
  subjectMin: 2,
  subjectMax: 150,
  topicMin: 2,
  topicMax: 300,
  descriptionMax: 5_000,
  instructionsMax: 4_000,
  sourceTextMin: 30,
  sourceTextMax: 60_000,
} as const;

export const generatePaperRequestSchema = z
  .object({
    sourceType: z.enum(["PDF", "TEXT", "HYBRID"]).default("PDF"),
    materialId: z.string().trim().optional(),
    sourceText: z
      .string()
      .trim()
      .max(
        QUESTION_GEN_LIMITS.sourceTextMax,
        `Reference content must not exceed ${QUESTION_GEN_LIMITS.sourceTextMax.toLocaleString()} characters.`
      )
      .optional(),
    subject: z
      .string()
      .trim()
      .min(QUESTION_GEN_LIMITS.subjectMin, "Subject is required.")
      .max(
        QUESTION_GEN_LIMITS.subjectMax,
        `Subject must be at most ${QUESTION_GEN_LIMITS.subjectMax} characters.`
      ),
    topic: z
      .string()
      .trim()
      .min(QUESTION_GEN_LIMITS.topicMin, "Topic is required.")
      .max(
        QUESTION_GEN_LIMITS.topicMax,
        `Topic must be at most ${QUESTION_GEN_LIMITS.topicMax} characters. Put longer syllabus details in Description / Context.`
      ),
    description: z
      .string()
      .trim()
      .max(
        QUESTION_GEN_LIMITS.descriptionMax,
        `Description must be at most ${QUESTION_GEN_LIMITS.descriptionMax.toLocaleString()} characters.`
      )
      .optional(),
    difficulty: z.enum(["EASY", "MEDIUM", "HARD", "MIXED"]).default("MEDIUM"),
    questionCount: z.coerce.number().int().min(1).max(30),
    questionTypes: z
      .array(z.enum(["MCQ", "MULTI_SELECT", "SHORT_ANSWER", "DESCRIPTIVE"]))
      .min(1, "Select at least one question type."),
    marksPerQuestion: z.coerce.number().positive().max(500).optional(),
    totalMarks: z.coerce.number().int().min(1).max(1000),
    language: z.string().trim().min(2).max(40).default("English"),
    instructions: z
      .string()
      .trim()
      .max(
        QUESTION_GEN_LIMITS.instructionsMax,
        `Instructions must be at most ${QUESTION_GEN_LIMITS.instructionsMax.toLocaleString()} characters.`
      )
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (
      (data.sourceType === "PDF" || data.sourceType === "HYBRID") &&
      !data.materialId
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Select or upload a PDF study material.",
        path: ["materialId"],
      });
    }
    if (
      (data.sourceType === "TEXT" || data.sourceType === "HYBRID") &&
      (!data.sourceText || data.sourceText.trim().length < 30)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide at least 30 characters of study text or notes.",
        path: ["sourceText"],
      });
    }
  });

export const generatedOptionSchema = z.object({
  label: z.string().trim().min(1).max(8),
  text: z.string().trim().min(1).max(500),
  isCorrect: z.boolean(),
});

export const generatedRubricCriterionSchema = z.object({
  name: z.string().trim().min(1).max(300),
  marks: z.coerce.number().positive().max(500),
});

export const generatedQuestionSchema = z.object({
  id: z.string().min(1).optional(),
  type: z.enum(["MCQ", "MULTI_SELECT", "SHORT_ANSWER", "DESCRIPTIVE"]),
  prompt: z.string().trim().min(5).max(3000),
  maxMarks: z.coerce.number().positive().max(500),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).default("MEDIUM"),
  explanation: z.string().trim().max(1500).optional(),
  options: z.array(generatedOptionSchema).optional(),
  rubric: z
    .object({
      criteria: z.array(generatedRubricCriterionSchema).min(1),
      sampleAnswer: z.string().trim().max(2500).optional(),
    })
    .optional(),
});

export const generatedPaperPayloadSchema = z.object({
  title: z.string().trim().min(3).max(240),
  subject: z.string().trim().min(2).max(150),
  topic: z.string().trim().min(2).max(300),
  questions: z.array(generatedQuestionSchema).min(1),
});

export const updateGeneratedPaperSchema = z.object({
  payload: generatedPaperPayloadSchema.optional(),
  approve: z.boolean().optional(),
});

export const publishGeneratedPaperSchema = z
  .object({
    code: z.string().trim().min(2).max(20),
    title: z.string().trim().min(3).max(140),
    description: z.string().trim().max(1000).optional(),
    instructions: z.string().trim().max(3000).optional(),
    durationMinutes: z.coerce.number().int().min(5).max(360),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
  })
  .refine((d) => d.endsAt > d.startsAt, {
    message: "End time must be after start time.",
    path: ["endsAt"],
  });

export type GeneratePaperRequest = z.infer<typeof generatePaperRequestSchema>;
export type GeneratedQuestion = z.infer<typeof generatedQuestionSchema>;
export type GeneratedPaperPayload = z.infer<typeof generatedPaperPayloadSchema>;
