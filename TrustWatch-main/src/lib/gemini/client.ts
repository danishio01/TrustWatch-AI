import { GoogleGenAI } from "@google/genai";

export type GeminiErrorCode =
  | "GEMINI_NOT_CONFIGURED"
  | "GEMINI_AUTH_ERROR"
  | "GEMINI_RATE_LIMIT"
  | "GEMINI_TIMEOUT"
  | "GEMINI_PARSE_ERROR"
  | "GEMINI_SERVICE_ERROR";

export class GeminiServiceError extends Error {
  constructor(
    public readonly code: GeminiErrorCode,
    message: string,
    public readonly statusCode: number = 502
  ) {
    super(message);
    this.name = "GeminiServiceError";
  }
}

export function getGeminiModelName(): string {
  return process.env.GEMINI_MODEL || "gemini-2.5-flash";
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiServiceError(
      "GEMINI_NOT_CONFIGURED",
      "Gemini AI is not configured on the server (GEMINI_API_KEY missing).",
      503
    );
  }
  return new GoogleGenAI({ apiKey });
}

/**
 * Strips optional markdown code fences and extracts a JSON object from Gemini text.
 */
export function extractJsonFromGeminiText(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new GeminiServiceError(
      "GEMINI_PARSE_ERROR",
      "Gemini returned an empty response.",
      502
    );
  }

  // Strip ```json ... ``` or ``` ... ``` fences if present
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    // Fallback: locate outermost JSON object
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
      } catch {
        // fall through to error
      }
    }
    throw new GeminiServiceError(
      "GEMINI_PARSE_ERROR",
      "Gemini returned malformed JSON that could not be parsed.",
      502
    );
  }
}

/**
 * Maps unknown SDK/network/timeout errors into safe, actionable GeminiServiceError instances
 * without exposing API keys or sensitive payloads.
 */
export function classifyGeminiError(error: unknown): GeminiServiceError {
  if (error instanceof GeminiServiceError) {
    return error;
  }

  const errObj = error as { status?: number; code?: string | number; message?: string };
  const status = typeof errObj?.status === "number" ? errObj.status : undefined;
  const msg =
    error instanceof Error
      ? error.message
      : typeof errObj?.message === "string"
        ? errObj.message
        : "Unexpected Gemini service error.";
  const lower = msg.toLowerCase();

  if (
    status === 401 ||
    status === 403 ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("permission denied") ||
    lower.includes("unauthenticated")
  ) {
    return new GeminiServiceError(
      "GEMINI_AUTH_ERROR",
      "Gemini API authentication failed. Verify the server API key configuration.",
      502
    );
  }

  if (
    status === 429 ||
    lower.includes("resource_exhausted") ||
    lower.includes("rate limit") ||
    lower.includes("quota")
  ) {
    return new GeminiServiceError(
      "GEMINI_RATE_LIMIT",
      "Gemini API rate limit reached. Please wait a moment and try again.",
      429
    );
  }

  if (
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    lower.includes("aborted") ||
    errObj?.code === "ETIMEDOUT"
  ) {
    return new GeminiServiceError(
      "GEMINI_TIMEOUT",
      "Gemini request timed out. Please try again.",
      504
    );
  }

  if (
    lower.includes("fetch failed") ||
    lower.includes("econnreset") ||
    lower.includes("enotfound") ||
    lower.includes("network")
  ) {
    return new GeminiServiceError(
      "GEMINI_SERVICE_ERROR",
      "Network error communicating with Gemini AI service.",
      502
    );
  }

  return new GeminiServiceError(
    "GEMINI_SERVICE_ERROR",
    `Gemini AI request failed: ${msg.slice(0, 200)}`,
    502
  );
}

export async function withGeminiTimeout<T>(
  promise: Promise<T>,
  timeoutMs = 45_000
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new GeminiServiceError(
              "GEMINI_TIMEOUT",
              `Gemini request timed out after ${Math.round(timeoutMs / 1000)}s.`,
              504
            )
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
