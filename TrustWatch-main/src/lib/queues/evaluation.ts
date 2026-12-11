import "server-only";
import { Queue } from "bullmq";
import { getBullMqConnectionOptions } from "@/lib/redis/config";

export const EVALUATION_QUEUE = "answer-evaluation";

const globalForEvalQueue = globalThis as unknown as {
  evalQueue: Queue | undefined;
};

export function getEvaluationQueue(): Queue {
  if (!globalForEvalQueue.evalQueue) {
    const queue = new Queue(EVALUATION_QUEUE, {
      connection: getBullMqConnectionOptions("producer"),
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 4000,
        },
        removeOnComplete: 100,
        removeOnFail: 100,
      },
    });
    queue.on("error", (err) => {
      console.error("[Queue][answer-evaluation] Redis error:", err.message);
    });
    globalForEvalQueue.evalQueue = queue;
  }
  return globalForEvalQueue.evalQueue;
}

export async function enqueueExamEvaluation(
  examId: string,
  threshold = 0.65
) {
  const queue = getEvaluationQueue();
  return queue.add(
    "evaluate-exam",
    { mode: "EVALUATE_AND_SIMILARITY", examId, threshold },
    { jobId: `eval-${examId}-${Date.now()}` }
  );
}

export async function enqueueSimilarityScan(
  examId: string,
  threshold = 0.65
) {
  const queue = getEvaluationQueue();
  return queue.add(
    "similarity-scan",
    { mode: "SIMILARITY_ONLY", examId, threshold },
    { jobId: `sim-${examId}-${Date.now()}` }
  );
}
