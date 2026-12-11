import { NextResponse } from "next/server";
import { ExamStatus, UserRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/http/api-error";

const updateAdminExamSchema = z.object({
  examId: z.string().min(1),
  status: z.nativeEnum(ExamStatus),
});

export async function GET() {
  const { errorResponse } = await requireApiSession([UserRole.ADMIN]);
  if (errorResponse) return errorResponse;

  try {
    const exams = await prisma.examination.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        code: true,
        title: true,
        status: true,
        startsAt: true,
        endsAt: true,
        durationMinutes: true,
        totalMarks: true,
        resultsPublished: true,
        teacher: {
          select: { id: true, name: true, email: true },
        },
        _count: {
          select: { questions: true, attempts: true },
        },
      },
    });

    return NextResponse.json({ exams });
  } catch (error) {
    return handleApiError(error, "Unable to load examinations.");
  }
}

export async function PATCH(request: Request) {
  const { session, errorResponse } = await requireApiSession([UserRole.ADMIN]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json().catch(() => null);
    const parsed = updateAdminExamSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid examination status update." },
        { status: 400 }
      );
    }

    const { examId, status } = parsed.data;
    const existing = await prisma.examination.findUnique({
      where: { id: examId },
      select: { id: true, status: true, code: true },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Examination not found." },
        { status: 404 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const exam = await tx.examination.update({
        where: { id: examId },
        data: { status },
        select: { id: true, code: true, title: true, status: true },
      });

      await tx.auditLog.create({
        data: {
          actorId: session.user.id,
          action: "ADMIN_EXAM_STATUS_UPDATED",
          targetType: "Examination",
          targetId: examId,
          metadata: {
            code: existing.code,
            previousStatus: existing.status,
            newStatus: status,
          },
        },
      });

      return exam;
    });

    return NextResponse.json({ exam: updated });
  } catch (error) {
    return handleApiError(error, "Unable to update examination status.");
  }
}
