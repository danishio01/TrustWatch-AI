import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { hashPassword } from "@/lib/auth/password";
import { registerSchema } from "@/lib/validations/auth";
import { checkRateLimit } from "@/lib/security/rate-limit";

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    const limit = checkRateLimit(`register:${ip}`, 5, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many registration attempts. Please try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSeconds) },
        }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Validation failed.",
          issues: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const role =
      parsed.data.role === "TEACHER" ? UserRole.TEACHER : UserRole.STUDENT;
    const dept = parsed.data.department ?? "General";
    const uniqueSuffix = Date.now().toString(36).toUpperCase();
    const resolvedUsn = parsed.data.usn?.toUpperCase() || `USN-${uniqueSuffix}`;

    if (role === UserRole.STUDENT) {
      const existingUsn = await prisma.studentProfile.findUnique({
        where: { usn: resolvedUsn },
        select: { id: true },
      });
      if (existingUsn) {
        return NextResponse.json(
          { error: "An account with this USN already exists." },
          { status: 409 }
        );
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: parsed.data.name,
          email,
          passwordHash,
          role,
          ...(role === UserRole.STUDENT
            ? {
                studentProfile: {
                  create: {
                    usn: resolvedUsn,
                    department: dept,
                    semester: "Semester 1",
                  },
                },
              }
            : {
                teacherProfile: {
                  create: {
                    employeeId: `FAC-${uniqueSuffix}`,
                    department: dept,
                    designation: "Faculty",
                  },
                },
              }),
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: "USER_REGISTERED",
          targetType: "User",
          targetId: user.id,
          ipAddress: ip,
          metadata: { role },
        },
      });

      return user;
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (error) {
    console.error("Registration error:", error);
    return NextResponse.json(
      { error: "Unable to complete registration." },
      { status: 500 }
    );
  }
}
