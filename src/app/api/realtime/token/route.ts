import { NextResponse } from "next/server";
import { z } from "zod";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { signRealtimeToken } from "@/lib/socket/realtime-token";
import { checkRateLimit } from "@/lib/security/rate-limit";

const tokenRequestSchema = z.object({
  examId: z.string().min(1),
  attemptId: z.string().optional(),
});

export async function POST(request: Request) {
  const { session, errorResponse } = await requireApiSession([
    UserRole.STUDENT,
    UserRole.TEACHER,
  ]);
  if (errorResponse || !session) {
    return errorResponse!;
  }

  const rate = checkRateLimit(`realtime-token:${session.user.id}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many token requests. Please retry shortly." },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = tokenRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "examId is required." },
      { status: 400 }
    );
  }

  const { examId, attemptId } = parsed.data;

  if (session.user.role === UserRole.TEACHER) {
    const exam = await prisma.examination.findUnique({
      where: { id: examId },
      select: { teacherId: true },
    });
    if (!exam) {
      return NextResponse.json(
        { error: "Examination not found." },
        { status: 404 }
      );
    }
    if (exam.teacherId !== session.user.id) {
      return NextResponse.json(
        { error: "Forbidden: cannot monitor another teacher's examination." },
        { status: 403 }
      );
    }

    const token = await signRealtimeToken({
      userId: session.user.id,
      role: "TEACHER",
      examId,
    });
    return NextResponse.json({
      token,
      url: process.env.NEXT_PUBLIC_REALTIME_URL ?? "http://localhost:4000",
    });
  }

  // Student
  if (!attemptId) {
    return NextResponse.json(
      { error: "attemptId is required for student realtime tokens." },
      { status: 400 }
    );
  }

  const attempt = await prisma.examinationAttempt.findUnique({
    where: { id: attemptId },
    select: { studentId: true, examinationId: true },
  });
  if (!attempt || attempt.examinationId !== examId) {
    return NextResponse.json(
      { error: "Examination attempt not found." },
      { status: 404 }
    );
  }
  if (attempt.studentId !== session.user.id) {
    return NextResponse.json(
      { error: "Forbidden: cannot connect to another student's attempt." },
      { status: 403 }
    );
  }

  const token = await signRealtimeToken({
    userId: session.user.id,
    role: "STUDENT",
    examId,
    attemptId,
  });

  return NextResponse.json({
    token,
    url: process.env.NEXT_PUBLIC_REALTIME_URL ?? "http://localhost:4000",
  });
}
