/**
 * PDF upload validation helpers.
 * PDFs are processed in-memory and never persisted to disk.
 * 4 MB limit stays safely within Vercel's 4.5 MB serverless request body cap.
 */
export const MAX_PDF_BYTES = 4 * 1024 * 1024; // 4 MB

export function isPdfBuffer(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
}
