import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/http/api-error";

const updateUserSchema = z.object({
  userId: z.string().min(1),
  isActive: z.boolean().optional(),
  role: z.nativeEnum(UserRole).optional(),
});

export async function GET(request: Request) {
  const { errorResponse } = await requireApiSession([UserRole.ADMIN]);
  if (errorResponse) {
    return errorResponse;
  }

  try {
    const url = new URL(request.url);
    const roleParam = url.searchParams.get("role");
    const search = url.searchParams.get("search")?.trim();

    const where = {
      ...(roleParam && Object.values(UserRole).includes(roleParam as UserRole)
        ? { role: roleParam as UserRole }
        : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const users = await prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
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
        _count: {
          select: { examinations: true, attempts: true },
        },
      },
    });

    return NextResponse.json({ users });
  } catch (error) {
    return handleApiError(error, "Unable to fetch directory users.");
  }
}

export async function PATCH(request: Request) {
  const { session, errorResponse } = await requireApiSession([UserRole.ADMIN]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json().catch(() => null);
    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Validation failed.",
          issues: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { userId, isActive, role } = parsed.data;
    if (userId === session.user.id && (isActive === false || (role && role !== UserRole.ADMIN))) {
      return NextResponse.json(
        { error: "Administrators cannot deactivate or demote their own account." },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, isActive: true, role: true },
    });

    if (!existing) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: {
          ...(typeof isActive === "boolean" ? { isActive } : {}),
          ...(role ? { role } : {}),
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: session.user.id,
          action: "ADMIN_USER_UPDATED",
          targetType: "User",
          targetId: userId,
          metadata: {
            previousIsActive: existing.isActive,
            newIsActive: user.isActive,
            previousRole: existing.role,
            newRole: user.role,
          },
        },
      });

      return user;
    });

    return NextResponse.json({ user: updated });
  } catch (error) {
    return handleApiError(error, "Unable to update user.");
  }
}
