import "server-only";
import { Queue } from "bullmq";
import { getBullMqConnectionOptions } from "@/lib/redis/config";

export const QUESTION_GENERATION_QUEUE = "question-generation";

const globalForQueue = globalThis as unknown as {
  questionGenQueue: Queue | undefined;
};

export function getQuestionGenerationQueue(): Queue {
  if (!globalForQueue.questionGenQueue) {
    const queue = new Queue(QUESTION_GENERATION_QUEUE, {
      connection: getBullMqConnectionOptions("producer"),
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 3000,
        },
        removeOnComplete: 100,
        removeOnFail: 100,
      },
    });
    queue.on("error", (err) => {
      console.error("[Queue][question-generation] Redis error:", err.message);
    });
    globalForQueue.questionGenQueue = queue;
  }
  return globalForQueue.questionGenQueue;
}

export async function enqueueQuestionGenerationJob(paperId: string) {
  const queue = getQuestionGenerationQueue();
  const existing = await queue.getJob(paperId);
  if (existing) {
    const state = await existing.getState();
    // If a prior attempt finished or failed, remove it so retry can re-enqueue cleanly
    // while keeping active/waiting/delayed jobs deduplicated.
    if (state === "completed" || state === "failed") {
      await existing.remove();
    } else {
      return existing;
    }
  }
  return queue.add(
    "generate-paper",
    { paperId },
    {
      jobId: paperId, // Idempotent per paperId
    }
  );
}
