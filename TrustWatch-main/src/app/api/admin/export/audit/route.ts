import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { buildCsv } from "@/lib/utils/csv";
import { handleApiError } from "@/lib/http/api-error";

export async function GET(request: Request) {
  const { session, errorResponse } = await requireApiSession([UserRole.ADMIN]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const url = new URL(request.url);
    const action = url.searchParams.get("action")?.trim() || undefined;
    const limit = Math.min(
      1000,
      Math.max(10, Number(url.searchParams.get("limit") || "500") || 500)
    );

    const logs = await prisma.auditLog.findMany({
      where: action ? { action } : undefined,
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        actor: {
          select: { name: true, email: true, role: true },
        },
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: session.user.id,
        action: "AUDIT_LOG_EXPORTED",
        targetType: "AuditLog",
        metadata: { exportedCount: logs.length, filterAction: action ?? null },
      },
    });

    const headers = [
      "ID",
      "Timestamp",
      "Action",
      "Actor Name",
      "Actor Email",
      "Actor Role",
      "Target Type",
      "Target ID",
      "IP Address",
      "Metadata",
    ];

    const rows = logs.map((log) => [
      log.id,
      log.createdAt.toISOString(),
      log.action,
      log.actor?.name ?? "System",
      log.actor?.email ?? "",
      log.actor?.role ?? "",
      log.targetType,
      log.targetId ?? "",
      log.ipAddress ?? "",
      JSON.stringify(log.metadata ?? {}),
    ]);

    const csv = buildCsv(headers, rows);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="trustwatch-audit-logs.csv"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error, "Unable to export audit logs.");
  }
}
