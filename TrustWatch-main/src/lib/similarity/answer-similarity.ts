import { GoogleGenAI } from "@google/genai";

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

function buildNgrams(tokens: string[], n = 3): Set<string> {
  const set = new Set<string>();
  if (tokens.length < n) {
    if (tokens.length > 0) set.add(tokens.join(" "));
    return set;
  }
  for (let i = 0; i <= tokens.length - n; i++) {
    set.add(tokens.slice(i, i + n).join(" "));
  }
  return set;
}

export function computeLexicalSimilarity(a: string, b: string): number {
  const tokA = tokenize(a);
  const tokB = tokenize(b);
  if (tokA.length === 0 || tokB.length === 0) return 0;

  // Token TF cosine
  const freqA = new Map<string, number>();
  const freqB = new Map<string, number>();
  for (const t of tokA) freqA.set(t, (freqA.get(t) ?? 0) + 1);
  for (const t of tokB) freqB.set(t, (freqB.get(t) ?? 0) + 1);

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [k, v] of freqA) {
    normA += v * v;
    if (freqB.has(k)) dot += v * (freqB.get(k) ?? 0);
  }
  for (const v of freqB.values()) normB += v * v;
  const tfCosine = normA > 0 && normB > 0 ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;

  // 3-gram Jaccard
  const ngA = buildNgrams(tokA, 3);
  const ngB = buildNgrams(tokB, 3);
  let inter = 0;
  for (const g of ngA) {
    if (ngB.has(g)) inter++;
  }
  const union = ngA.size + ngB.size - inter;
  const jaccard = union > 0 ? inter / union : 0;

  return Number((0.6 * tfCosine + 0.4 * jaccard).toFixed(3));
}

export function extractMatchingPassages(a: string, b: string): string[] {
  const tokA = tokenize(a);
  const tokB = tokenize(b);
  const ngB = buildNgrams(tokB, 4);
  const matches: string[] = [];

  for (let i = 0; i <= tokA.length - 4; i++) {
    const phrase = tokA.slice(i, i + 4).join(" ");
    if (ngB.has(phrase) && !matches.some((m) => m.includes(phrase))) {
      matches.push(phrase);
      if (matches.length >= 5) break;
    }
  }
  return matches;
}

export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length === 0 || vecA.length !== vecB.length) return 0;
  let dot = 0;
  let nA = 0;
  let nB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    nA += vecA[i] * vecA[i];
    nB += vecB[i] * vecB[i];
  }
  if (nA === 0 || nB === 0) return 0;
  return Number(Math.max(0, Math.min(1, dot / (Math.sqrt(nA) * Math.sqrt(nB)))).toFixed(3));
}

export async function embedTextsWithGemini(
  texts: string[]
): Promise<(number[] | null)[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || texts.length === 0) return texts.map(() => null);

  const ai = new GoogleGenAI({ apiKey });
  const results: (number[] | null)[] = [];

  for (const text of texts) {
    const trimmed = text.trim();
    if (!trimmed) {
      results.push(null);
      continue;
    }
    try {
      const res = await ai.models.embedContent({
        model: "text-embedding-004",
        contents: trimmed.slice(0, 6000),
      });
      const values = res.embeddings?.[0]?.values ?? null;
      results.push(values);
    } catch {
      results.push(null);
    }
  }

  return results;
}

export interface SubmissionTextItem {
  attemptId: string;
  text: string;
}

export interface PairSimilarityResult {
  attemptAId: string;
  attemptBId: string;
  lexicalScore: number;
  semanticScore: number;
  combinedScore: number;
  matchingPassages: string[];
  flagged: boolean;
}

export async function analyzeQuestionSimilarity(
  submissions: SubmissionTextItem[],
  threshold = 0.65
): Promise<PairSimilarityResult[]> {
  const nonEmpty = submissions.filter((s) => s.text.trim().length >= 15);
  if (nonEmpty.length < 2) return [];

  const embeddings = await embedTextsWithGemini(nonEmpty.map((s) => s.text));
  const pairs: PairSimilarityResult[] = [];

  for (let i = 0; i < nonEmpty.length; i++) {
    for (let j = i + 1; j < nonEmpty.length; j++) {
      const a = nonEmpty[i];
      const b = nonEmpty[j];
      const [first, second] =
        a.attemptId < b.attemptId ? [a, b] : [b, a];
      const [vecFirst, vecSecond] =
        a.attemptId < b.attemptId
          ? [embeddings[i], embeddings[j]]
          : [embeddings[j], embeddings[i]];

      const lexicalScore = computeLexicalSimilarity(first.text, second.text);
      const semanticScore =
        vecFirst && vecSecond
          ? cosineSimilarity(vecFirst, vecSecond)
          : lexicalScore;
      const combinedScore = Number(
        (0.45 * lexicalScore + 0.55 * semanticScore).toFixed(3)
      );

      pairs.push({
        attemptAId: first.attemptId,
        attemptBId: second.attemptId,
        lexicalScore,
        semanticScore,
        combinedScore,
        matchingPassages: extractMatchingPassages(first.text, second.text),
        flagged: combinedScore >= threshold,
      });
    }
  }

  return pairs;
}
