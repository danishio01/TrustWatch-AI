import "dotenv/config";
import path from "node:path";
import { UnrecoverableError, Worker } from "bullmq";
import { z } from "zod";
import {
  AttemptStatus,
  EvaluationStatus,
  PaperGenerationStatus,
  PrismaClient,
  QuestionType,
} from "@prisma/client";
import Redis from "ioredis";
import { generatePaperRequestSchema } from "../src/lib/validations/question-generation";
import { generateQuestionsFromMaterial } from "../src/lib/gemini/question-generator";
import { GeminiServiceError } from "../src/lib/gemini/client";
import { evaluateDescriptiveAnswerWithGemini } from "../src/lib/gemini/answer-evaluator";
import { analyzeQuestionSimilarity } from "../src/lib/similarity/answer-similarity";
import {
  getBullMqConnectionOptions,
  getIoredisOptions,
  getRedisUrl,
} from "../src/lib/redis/config";

const QUEUE_NAME = "question-generation";
const REALTIME_CHANNEL = "trustwatch:realtime";

export interface StartWorkersOptions {
  prisma?: PrismaClient;
  registerSignals?: boolean;
}

export async function startWorkers(options?: StartWorkersOptions) {
  const REDIS_URL = getRedisUrl();
  const ownsPrisma = !options?.prisma;
  const prisma = options?.prisma ?? new PrismaClient();
  const registerSignals = options?.registerSignals ?? true;

  const redisPub = new Redis(REDIS_URL, {
    ...getIoredisOptions("publisher"),
    lazyConnect: false,
  });
  redisPub.on("error", (err) => {
    console.error("[Worker][redisPub] Redis error:", err.message);
  });

  const worker = new Worker<{ paperId: string }>(
  QUEUE_NAME,
  async (job) => {
    const { paperId } = job.data;
    const tag = `[Worker][question-generation][job:${job.id}][paper:${paperId}]`;
    console.log(`${tag} Received job (attempt ${job.attemptsMade + 1}/${job.opts.attempts ?? 3})`);

    const paper = await prisma.generatedQuestionPaper.findUnique({
      where: { id: paperId },
      include: { material: true },
    });

    if (!paper) {
      throw new UnrecoverableError(`GeneratedQuestionPaper ${paperId} not found.`);
    }

    // Idempotency guard: skip if already ready/approved/published
    if (
      paper.status === PaperGenerationStatus.READY_FOR_REVIEW ||
      paper.status === PaperGenerationStatus.APPROVED ||
      paper.status === PaperGenerationStatus.PUBLISHED
    ) {
      console.log(`${tag} Skipping — already in status ${paper.status}`);
      return { skipped: true, status: paper.status };
    }

    await prisma.generatedQuestionPaper.update({
      where: { id: paperId },
      data: { status: PaperGenerationStatus.PROCESSING, errorMessage: null },
    });

    const parsedConfig = generatePaperRequestSchema.safeParse(paper.promptConfig);
    if (!parsedConfig.success) {
      const firstIssue = parsedConfig.error.issues[0];
      throw new UnrecoverableError(
        `Invalid stored generation config (${firstIssue?.path.join(".") || "config"}): ${firstIssue?.message ?? "validation failed"}`
      );
    }
    const config = parsedConfig.data;
    console.log(`${tag} Config validated (sourceType=${config.sourceType}, count=${config.questionCount})`);

    let pdfText = "";
    if (paper.material) {
      pdfText = paper.material.extractedText?.trim() ?? "";
      if (!pdfText) {
        throw new UnrecoverableError(
          `Extracted text is missing for study material ${paper.material.id}. Please re-upload the PDF.`
        );
      }
    }

    const combinedText = [pdfText, config.sourceText ?? ""]
      .map((s) => s.trim())
      .filter(Boolean)
      .join("\n\n---\n\n");

    if (!combinedText) {
      throw new UnrecoverableError(
        "No study material text or PDF content available."
      );
    }

    console.log(`${tag} Calling Gemini (${combinedText.length} chars)...`);
    let payload;
    let modelUsed: string;
    try {
      const generated = await generateQuestionsFromMaterial(combinedText, config);
      payload = generated.payload;
      modelUsed = generated.modelUsed;
    } catch (err) {
      if (
        err instanceof GeminiServiceError &&
        (err.code === "GEMINI_NOT_CONFIGURED" || err.code === "GEMINI_AUTH_ERROR")
      ) {
        throw new UnrecoverableError(err.message);
      }
      throw err;
    }
    console.log(`${tag} Gemini generated ${payload.questions.length} question(s) via ${modelUsed}`);

    await prisma.generatedQuestionPaper.update({
      where: { id: paperId },
      data: {
        status: PaperGenerationStatus.READY_FOR_REVIEW,
        generatedPayload: payload,
        modelUsed,
        errorMessage: null,
      },
    });
    console.log(`${tag} Saved READY_FOR_REVIEW to PostgreSQL`);

    await prisma.auditLog.create({
      data: {
        actorId: paper.teacherId,
        action: "AI_PAPER_GENERATED",
        targetType: "GeneratedQuestionPaper",
        targetId: paperId,
        metadata: {
          modelUsed,
          questionCount: payload.questions.length,
        },
      },
    });

    await redisPub
      .publish(
        REALTIME_CHANNEL,
        JSON.stringify({
          type: "PAPER_GENERATED",
          paperId,
          teacherId: paper.teacherId,
          status: PaperGenerationStatus.READY_FOR_REVIEW,
        })
      )
      .catch(() => {});

    return { ok: true, questionCount: payload.questions.length };
  },
  {
    connection: getBullMqConnectionOptions("worker"),
    concurrency: 2,
    drainDelay: 30,
    stalledInterval: 120_000,
  }
);

worker.on("error", (err) => {
  console.error("[Worker][question-generation] Worker error:", err.message);
});

worker.on("failed", async (job, err) => {
  const paperId = job?.data?.paperId;
  const isUnrecoverable = err instanceof UnrecoverableError;
  console.error(
    `[Worker][question-generation][job:${job?.id}][paper:${paperId}] Failed (attempt ${job?.attemptsMade ?? 0}/${job?.opts.attempts ?? 3}):`,
    err.message
  );
  if (
    paperId &&
    job &&
    (isUnrecoverable || job.attemptsMade >= (job.opts.attempts ?? 3))
  ) {
    await prisma.generatedQuestionPaper
      .update({
        where: { id: paperId },
        data: {
          status: PaperGenerationStatus.FAILED,
          errorMessage: err.message.slice(0, 500),
        },
      })
      .catch(() => {});
  }
});

worker.on("ready", () => {
  console.log(`[TrustWatch Worker] BullMQ listening on queue "${QUEUE_NAME}"`);
});

// ==========================================
// PHASE 7: EVALUATION & SIMILARITY WORKER
// ==========================================
const EVAL_QUEUE = "answer-evaluation";

const evaluationJobSchema = z.object({
  mode: z.enum(["EVALUATE_AND_SIMILARITY", "SIMILARITY_ONLY"]),
  examId: z.string().min(1),
  threshold: z.number().min(0.1).max(0.99),
});

const evaluationWorker = new Worker<{
  mode: "EVALUATE_AND_SIMILARITY" | "SIMILARITY_ONLY";
  examId: string;
  threshold: number;
}>(
  EVAL_QUEUE,
  async (job) => {
    const { mode, examId, threshold } = evaluationJobSchema.parse(job.data);

    await prisma.examination.update({
      where: { id: examId },
      data: {
        evaluationJobStatus: "PROCESSING",
        similarityThreshold: threshold,
      },
    });

    const exam = await prisma.examination.findUnique({
      where: { id: examId },
      include: {
        questions: {
          where: {
            type: {
              in: [QuestionType.SHORT_ANSWER, QuestionType.DESCRIPTIVE],
            },
          },
          include: { rubric: true },
        },
        attempts: {
          where: {
            status: {
              in: [AttemptStatus.SUBMITTED, AttemptStatus.FORCE_SUBMITTED],
            },
          },
          include: {
            answers: {
              include: { evaluation: true },
            },
          },
        },
      },
    });

    if (!exam) {
      throw new Error(`Examination ${examId} not found.`);
    }

    if (mode === "EVALUATE_AND_SIMILARITY") {
      const questionMap = new Map(exam.questions.map((q) => [q.id, q]));

      for (const attempt of exam.attempts) {
        for (const ans of attempt.answers) {
          const question = questionMap.get(ans.questionId);
          if (!question) continue;

          // Idempotency: do not re-evaluate answers already graded/reviewed
          if (
            ans.evaluation &&
            (ans.evaluation.status === EvaluationStatus.AI_GRADED ||
              ans.evaluation.status === EvaluationStatus.REVIEWED)
          ) {
            continue;
          }

          const rubricCriteria = Array.isArray(question.rubric?.criteria)
            ? (question.rubric.criteria as { name: string; marks: number }[])
            : undefined;

          const { output, needsHumanReview } =
            await evaluateDescriptiveAnswerWithGemini({
              questionPrompt: question.prompt,
              questionType: question.type,
              maxMarks: question.maxMarks,
              studentAnswer: ans.textResponse ?? "",
              rubricCriteria,
              sampleAnswer: question.rubric?.sampleAnswer,
            });

          await prisma.evaluation.upsert({
            where: { answerId: ans.id },
            update: {
              aiScore: output.suggestedMarks,
              confidence: output.confidence,
              needsHumanReview,
              aiFeedback: output.explanation,
              rubricBreakdown: output.criteriaAssessment,
              aiPayload: output,
              status: EvaluationStatus.AI_GRADED,
            },
            create: {
              answerId: ans.id,
              aiScore: output.suggestedMarks,
              confidence: output.confidence,
              needsHumanReview,
              aiFeedback: output.explanation,
              rubricBreakdown: output.criteriaAssessment,
              aiPayload: output,
              status: EvaluationStatus.AI_GRADED,
            },
          });

          // Polite pacing for Gemini rate limits
          await new Promise((r) => setTimeout(r, 300));
        }
      }
    }

    // Cross-submission similarity analysis per subjective question
    for (const question of exam.questions) {
      const submissions = exam.attempts
        .map((att) => {
          const ans = att.answers.find((a) => a.questionId === question.id);
          return {
            attemptId: att.id,
            text: ans?.textResponse ?? "",
          };
        })
        .filter((s) => s.text.trim().length > 0);

      const pairs = await analyzeQuestionSimilarity(submissions, threshold);
      for (const pair of pairs) {
        await prisma.similarityReport.upsert({
          where: {
            examinationId_questionId_attemptAId_attemptBId: {
              examinationId: examId,
              questionId: question.id,
              attemptAId: pair.attemptAId,
              attemptBId: pair.attemptBId,
            },
          },
          update: {
            lexicalScore: pair.lexicalScore,
            semanticScore: pair.semanticScore,
            combinedScore: pair.combinedScore,
            matchingPassages: pair.matchingPassages,
            flagged: pair.flagged,
            thresholdUsed: threshold,
            explanation: pair.flagged
              ? "Similarity exceeds configured threshold; flagged as an investigation signal only."
              : null,
          },
          create: {
            examinationId: examId,
            questionId: question.id,
            attemptAId: pair.attemptAId,
            attemptBId: pair.attemptBId,
            lexicalScore: pair.lexicalScore,
            semanticScore: pair.semanticScore,
            combinedScore: pair.combinedScore,
            matchingPassages: pair.matchingPassages,
            flagged: pair.flagged,
            thresholdUsed: threshold,
            explanation: pair.flagged
              ? "Similarity exceeds configured threshold; flagged as an investigation signal only."
              : null,
          },
        });
      }
    }

    await prisma.examination.update({
      where: { id: examId },
      data: { evaluationJobStatus: "COMPLETED" },
    });

    await prisma.auditLog.create({
      data: {
        actorId: exam.teacherId,
        action: "EXAM_EVALUATION_COMPLETED",
        targetType: "Examination",
        targetId: examId,
        metadata: { mode, threshold },
      },
    });

    return { ok: true, examId };
  },
  {
    connection: getBullMqConnectionOptions("worker"),
    concurrency: 1,
    drainDelay: 30,
    stalledInterval: 120_000,
  }
);

evaluationWorker.on("error", (err) => {
  console.error("[Worker][answer-evaluation] Worker error:", err.message);
});

evaluationWorker.on("failed", async (job, err) => {
  const examId = job?.data?.examId;
  console.error(`[EvalWorker] Job ${job?.id} failed:`, err.message);
  if (examId && job && job.attemptsMade >= (job.opts.attempts ?? 3)) {
    await prisma.examination
      .update({
        where: { id: examId },
        data: { evaluationJobStatus: "FAILED" },
      })
      .catch(() => {});
  }
});

evaluationWorker.on("ready", () => {
  console.log(`[TrustWatch Worker] BullMQ listening on queue "${EVAL_QUEUE}"`);
});

  let shuttingDown = false;
  const shutdown = async (signal?: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(
      `[TrustWatch Worker]${signal ? ` Received ${signal},` : ""} shutting down...`
    );
    await Promise.allSettled([
      worker.close(),
      evaluationWorker.close(),
      redisPub.quit(),
      ...(ownsPrisma ? [prisma.$disconnect()] : []),
    ]);
  };

  if (registerSignals) {
    process.on("SIGINT", () => {
      void shutdown("SIGINT").then(() => process.exit(0));
    });
    process.on("SIGTERM", () => {
      void shutdown("SIGTERM").then(() => process.exit(0));
    });
  }

  return { worker, evaluationWorker, redisPub, shutdown };
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const isDirectWorkerRun =
  entryPath.endsWith(path.join("workers", "index.ts")) ||
  entryPath.endsWith(path.join("workers", "index.js"));

if (isDirectWorkerRun) {
  startWorkers({ registerSignals: true }).catch((err) => {
    console.error("[TrustWatch Worker] Fatal startup error:", err);
    process.exit(1);
  });
}
