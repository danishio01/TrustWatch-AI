import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/http/api-error";

export async function GET(request: Request) {
  const { errorResponse } = await requireApiSession([UserRole.ADMIN]);
  if (errorResponse) {
    return errorResponse;
  }

  try {
    const url = new URL(request.url);
    const action = url.searchParams.get("action")?.trim() || undefined;
    const page = Math.max(1, Number(url.searchParams.get("page") || "1") || 1);
    const pageSize = Math.min(
      50,
      Math.max(10, Number(url.searchParams.get("pageSize") || "20") || 20)
    );

    const where = action
      ? { action: { contains: action, mode: "insensitive" as const } }
      : undefined;

    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          actor: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
            },
          },
        },
      }),
    ]);

    return NextResponse.json({
      logs,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    });
  } catch (error) {
    return handleApiError(error, "Unable to load audit logs.");
  }
}
