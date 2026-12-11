import { z } from "zod";

export const LOW_CONFIDENCE_THRESHOLD = 0.72;

export const criterionAssessmentSchema = z.object({
  criterionName: z.string().trim().min(1),
  maxMarks: z.coerce.number().nonnegative(),
  awardedMarks: z.coerce.number().nonnegative(),
  reasoning: z.string().trim().min(1),
});

export const aiEvaluationOutputSchema = z.object({
  suggestedMarks: z.coerce.number().nonnegative(),
  maxMarks: z.coerce.number().positive(),
  criteriaAssessment: z.array(criterionAssessmentSchema).min(1),
  explanation: z.string().trim().min(5),
  missingConcepts: z.array(z.string().trim()),
  strengths: z.array(z.string().trim()),
  weaknesses: z.array(z.string().trim()),
  confidence: z.coerce.number().min(0).max(1),
});

export const teacherReviewSchema = z.object({
  finalScore: z.coerce.number().min(0).max(1000),
  teacherNotes: z.string().trim().max(2000).optional(),
  aiFeedback: z.string().trim().max(3000).optional(),
  criteriaMarks: z.array(criterionAssessmentSchema).optional(),
  action: z.enum(["SAVE", "APPROVE", "REOPEN"]).default("APPROVE"),
});

export const amendmentSchema = z.object({
  correctedScore: z.coerce.number().min(0).max(1000),
  reason: z.string().trim().min(5, "Provide a clear reason for the amendment.").max(1000),
  teacherNotes: z.string().trim().max(2000).optional(),
});

export const similarityConfigSchema = z.object({
  threshold: z.coerce.number().min(0.3).max(0.98).default(0.65),
});

export const manualEvaluationItemSchema = z.object({
  questionId: z.string().trim().min(1),
  finalScore: z.coerce.number().min(0).max(1000),
  teacherNotes: z.string().trim().max(2000).optional(),
});

export const manualEvaluationBatchSchema = z.object({
  evaluations: z.array(manualEvaluationItemSchema).min(1).max(200),
});

export const questionSuggestionSchema = z.object({
  answerId: z.string().trim().min(1).optional(),
  studentId: z.string().trim().min(1).optional(),
  questionId: z.string().trim().min(1).optional(),
});

export type AiEvaluationOutput = z.infer<typeof aiEvaluationOutputSchema>;
export type TeacherReviewInput = z.infer<typeof teacherReviewSchema>;
export type ManualEvaluationItem = z.infer<typeof manualEvaluationItemSchema>;
