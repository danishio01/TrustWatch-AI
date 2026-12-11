import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/http/api-error";

const updateProfileSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(100),
  department: z.string().trim().min(2).max(120).optional(),
  semester: z.string().trim().min(1).max(60).optional(),
  designation: z.string().trim().min(2).max(100).optional(),
});

export async function GET() {
  const { session, errorResponse } = await requireApiSession([
    UserRole.STUDENT,
    UserRole.TEACHER,
    UserRole.ADMIN,
  ]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        studentProfile: {
          select: { usn: true, department: true, semester: true },
        },
        teacherProfile: {
          select: { employeeId: true, department: true, designation: true },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    return NextResponse.json({ user });
  } catch (error) {
    return handleApiError(error, "Unable to fetch profile.");
  }
}

export async function PATCH(request: Request) {
  const { session, errorResponse } = await requireApiSession([
    UserRole.STUDENT,
    UserRole.TEACHER,
    UserRole.ADMIN,
  ]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json().catch(() => null);
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Validation failed.",
          issues: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { name, department, semester, designation } = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: session.user.id },
        data: { name },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          studentProfile: true,
          teacherProfile: true,
        },
      });

      if (session.user.role === UserRole.STUDENT && user.studentProfile) {
        await tx.studentProfile.update({
          where: { userId: session.user.id },
          data: {
            ...(department ? { department } : {}),
            ...(semester ? { semester } : {}),
          },
        });
      } else if (session.user.role === UserRole.TEACHER && user.teacherProfile) {
        await tx.teacherProfile.update({
          where: { userId: session.user.id },
          data: {
            ...(department ? { department } : {}),
            ...(designation ? { designation } : {}),
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: session.user.id,
          action: "PROFILE_UPDATED",
          targetType: "User",
          targetId: session.user.id,
        },
      });

      return tx.user.findUnique({
        where: { id: session.user.id },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          studentProfile: {
            select: { usn: true, department: true, semester: true },
          },
          teacherProfile: {
            select: { employeeId: true, department: true, designation: true },
          },
        },
      });
    });

    return NextResponse.json({ user: updated });
  } catch (error) {
    return handleApiError(error, "Unable to update profile.");
  }
}
