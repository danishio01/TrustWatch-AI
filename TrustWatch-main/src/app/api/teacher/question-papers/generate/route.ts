import { NextResponse } from "next/server";
import { PaperGenerationStatus, UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { generatePaperRequestSchema } from "@/lib/validations/question-generation";
import { enqueueQuestionGenerationJob } from "@/lib/queues/question-generation";

export async function POST(request: Request) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json().catch(() => null);
    const parsed = generatePaperRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Invalid question generation configuration.",
          issues: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    let verifiedMaterialId: string | null = null;
    if (parsed.data.materialId) {
      const material = await prisma.uploadedStudyMaterial.findUnique({
        where: { id: parsed.data.materialId },
        select: { id: true, teacherId: true },
      });

      if (!material) {
        return NextResponse.json(
          { error: "Study material not found." },
          { status: 404 }
        );
      }
      if (material.teacherId !== session.user.id) {
        return NextResponse.json(
          { error: "Forbidden: you do not own this study material." },
          { status: 403 }
        );
      }
      verifiedMaterialId = material.id;
    }

    const paper = await prisma.generatedQuestionPaper.create({
      data: {
        teacherId: session.user.id,
        materialId: verifiedMaterialId,
        status: PaperGenerationStatus.QUEUED,
        promptConfig: parsed.data,
      },
    });

    await prisma.generatedQuestionPaper.update({
      where: { id: paper.id },
      data: { jobId: paper.id },
    });

    await enqueueQuestionGenerationJob(paper.id);

    return NextResponse.json(
      { paperId: paper.id, status: paper.status },
      { status: 202 }
    );
  } catch (error) {
    console.error("Enqueue generation error:", error);
    return NextResponse.json(
      { error: "Unable to queue question generation job." },
      { status: 500 }
    );
  }
}
