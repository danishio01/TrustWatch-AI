import { describe, expect, it } from "vitest";
import {
  computeLexicalSimilarity,
  cosineSimilarity,
  extractMatchingPassages,
} from "@/lib/similarity/answer-similarity";
import { buildCsv, escapeCsvCell } from "@/lib/utils/csv";

describe("Similarity Engine & CSV Export Safety", () => {
  it("computes high similarity for near-identical answers and low for unrelated", () => {
    const a =
      "Bellman-Ford relaxes all edges V minus 1 times and detects negative weight cycles in graphs.";
    const b =
      "Bellman-Ford relaxes all edges V minus 1 times and detects negative weight cycles reliably.";
    const c =
      "Virtual memory uses page tables and TLB caches to translate virtual addresses to physical frames.";

    expect(computeLexicalSimilarity(a, b)).toBeGreaterThan(0.75);
    expect(computeLexicalSimilarity(a, c)).toBeLessThan(0.2);

    const passages = extractMatchingPassages(a, b);
    expect(passages.length).toBeGreaterThan(0);
  });

  it("computes bounded cosine similarity for embedding vectors", () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBe(1);
    expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBe(0);
    expect(cosineSimilarity([], [])).toBe(0);
  });

  it("escapes CSV cells and neutralizes formula injection", () => {
    expect(escapeCsvCell("=CMD('calc')")).toBe("'=CMD('calc')");
    expect(escapeCsvCell("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");
    expect(escapeCsvCell('-1+1')).toBe("'-1+1");
    expect(escapeCsvCell('@IMPORT')).toBe("'@IMPORT");
    expect(escapeCsvCell('Hello, "World"')).toBe('"Hello, ""World"""');

    const csv = buildCsv(["Name", "Formula"], [["Alice", "=1+1"]]);
    expect(csv).toBe("Name,Formula\r\nAlice,'=1+1");
  });
});
