import { PDFParse } from "pdf-parse";

export class PdfExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PdfExtractionError";
  }
}

export async function extractPdfText(buffer: Buffer): Promise<string> {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const result = await parser.getText();
    const cleaned = result.text.replace(/\s+\n/g, "\n").trim();
    if (!cleaned) {
      throw new PdfExtractionError(
        "No readable text found in PDF. Scanned image-only PDFs are not supported."
      );
    }
    return cleaned;
  } catch (err) {
    if (err instanceof PdfExtractionError) {
      throw err;
    }
    throw new PdfExtractionError(
      "Unable to extract readable text from this PDF. The file may be corrupted or password-protected."
    );
  } finally {
    await parser.destroy().catch(() => {});
  }
}
