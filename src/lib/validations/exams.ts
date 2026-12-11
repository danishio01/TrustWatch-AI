import { z } from "zod";

const baseExamSchema = z.object({
  code: z.string().trim().min(2, "Course code is required.").max(20),
  title: z.string().trim().min(3, "Exam title is required.").max(140),
  description: z.string().trim().max(1000).optional(),
  instructions: z.string().trim().max(3000).optional(),
  durationMinutes: z.coerce
    .number()
    .int()
    .min(5, "Duration must be at least 5 minutes.")
    .max(360, "Duration cannot exceed 360 minutes."),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  totalMarks: z.coerce.number().int().min(1).max(1000).optional(),
});

export const createExamSchema = baseExamSchema.refine(
  (data) => data.endsAt > data.startsAt,
  {
    message: "End time must be after start time.",
    path: ["endsAt"],
  }
);

export const updateExamSchema = baseExamSchema.partial();

export const examStatusTransitionSchema = z.object({
  status: z.enum([
    "DRAFT",
    "PUBLISHED",
    "IN_PROGRESS",
    "UNDER_REVIEW",
    "COMPLETED",
    "ARCHIVED",
  ]),
});

export const questionOptionInputSchema = z.object({
  label: z.string().trim().min(1).max(8),
  text: z.string().trim().min(1, "Option text is required.").max(500),
  isCorrect: z.boolean().default(false),
});

export const rubricCriterionSchema = z.object({
  name: z.string().trim().min(1).max(120),
  marks: z.coerce.number().positive().max(500),
});

export const questionInputSchema = z
  .object({
    type: z.enum(["MCQ", "MULTI_SELECT", "SHORT_ANSWER", "DESCRIPTIVE"]),
    prompt: z.string().trim().min(5, "Question prompt is required.").max(3000),
    maxMarks: z.coerce.number().positive().max(500),
    difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).default("MEDIUM"),
    explanation: z.string().trim().max(1500).optional(),
    options: z.array(questionOptionInputSchema).optional(),
    rubric: z
      .object({
        criteria: z.array(rubricCriterionSchema).min(1),
        sampleAnswer: z.string().trim().max(2000).optional(),
      })
      .optional(),
  })
  .superRefine((val, ctx) => {
    if (val.type === "MCQ" || val.type === "MULTI_SELECT") {
      if (!val.options || val.options.length < 2) {
        ctx.addIssue({
          code: "custom",
          message: "Objective questions require at least 2 options.",
          path: ["options"],
        });
        return;
      }
      const correctCount = val.options.filter((o) => o.isCorrect).length;
      if (val.type === "MCQ" && correctCount !== 1) {
        ctx.addIssue({
          code: "custom",
          message: "Single-choice MCQ must have exactly 1 correct option.",
          path: ["options"],
        });
      }
      if (val.type === "MULTI_SELECT" && correctCount < 1) {
        ctx.addIssue({
          code: "custom",
          message: "Multi-select questions require at least 1 correct option.",
          path: ["options"],
        });
      }
    }
  });

export const saveAnswerSchema = z.object({
  questionId: z.string().min(1),
  selectedOptionId: z.string().nullable().optional(),
  selectedOptionIds: z.array(z.string()).optional(),
  textResponse: z.string().max(15000).nullable().optional(),
});

export type CreateExamInput = z.infer<typeof createExamSchema>;
export type QuestionInput = z.infer<typeof questionInputSchema>;
export type SaveAnswerInput = z.infer<typeof saveAnswerSchema>;
