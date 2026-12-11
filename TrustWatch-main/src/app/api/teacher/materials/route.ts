import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import {
  extractPdfText,
  PdfExtractionError,
} from "@/lib/pdf/extract-text";
import {
  isPdfBuffer,
  MAX_PDF_BYTES,
} from "@/lib/storage/private-files";

export async function GET() {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  const materials = await prisma.uploadedStudyMaterial.findMany({
    where: { teacherId: session.user.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      fileName: true,
      mimeType: true,
      fileSizeBytes: true,
      createdAt: true,
      _count: { select: { generatedPapers: true } },
    },
  });

  return NextResponse.json({ materials });
}

export async function POST(request: Request) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const titleInput = formData.get("title");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "A PDF file is required." },
        { status: 400 }
      );
    }

    if (
      file.type !== "application/pdf" &&
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
      return NextResponse.json(
        { error: "Only PDF files are permitted." },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > MAX_PDF_BYTES) {
      return NextResponse.json(
        { error: "PDF file size must be between 1 byte and 4 MB." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!isPdfBuffer(buffer)) {
      return NextResponse.json(
        { error: "Uploaded file is not a valid PDF document." },
        { status: 400 }
      );
    }

    let extractedText: string;
    try {
      extractedText = await extractPdfText(buffer);
    } catch (err) {
      const message =
        err instanceof PdfExtractionError
          ? err.message
          : "Unable to read text from the uploaded PDF.";
      return NextResponse.json({ error: message }, { status: 400 });
    }

    const title =
      typeof titleInput === "string" && titleInput.trim().length >= 2
        ? titleInput.trim().slice(0, 140)
        : file.name.replace(/\.pdf$/i, "");

    const material = await prisma.uploadedStudyMaterial.create({
      data: {
        teacherId: session.user.id,
        title,
        fileName: file.name.slice(0, 180),
        mimeType: "application/pdf",
        fileSizeBytes: file.size,
        storageKey: "",
        extractedText,
      },
      select: {
        id: true,
        title: true,
        fileName: true,
        mimeType: true,
        fileSizeBytes: true,
        createdAt: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: session.user.id,
        action: "STUDY_MATERIAL_UPLOADED",
        targetType: "UploadedStudyMaterial",
        targetId: material.id,
        metadata: { fileSizeBytes: file.size },
      },
    });

    return NextResponse.json({ material }, { status: 201 });
  } catch (error) {
    console.error("Material upload error:", error);
    return NextResponse.json(
      { error: "Unable to process PDF upload." },
      { status: 500 }
    );
  }
}
