import { NextResponse } from "next/server";
import { AttemptStatus, UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/http/api-error";

export async function GET() {
  const { errorResponse } = await requireApiSession([UserRole.ADMIN]);
  if (errorResponse) return errorResponse;

  try {
    const [
      totalUsers,
      activeUsers,
      studentCount,
      teacherCount,
      adminCount,
      examGroups,
      totalAttempts,
      submittedAttempts,
      totalProctoringEvents,
      totalAuditLogs,
      recentAuditLogs,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { isActive: true } }),
      prisma.user.count({ where: { role: UserRole.STUDENT } }),
      prisma.user.count({ where: { role: UserRole.TEACHER } }),
      prisma.user.count({ where: { role: UserRole.ADMIN } }),
      prisma.examination.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
      prisma.examinationAttempt.count(),
      prisma.examinationAttempt.count({
        where: {
          status: {
            in: [AttemptStatus.SUBMITTED, AttemptStatus.FORCE_SUBMITTED],
          },
        },
      }),
      prisma.proctoringEvent.count(),
      prisma.auditLog.count(),
      prisma.auditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 10,
        include: {
          actor: { select: { id: true, name: true, email: true, role: true } },
        },
      }),
    ]);

    const examByStatus: Record<string, number> = {};
    let totalExams = 0;
    for (const g of examGroups) {
      examByStatus[g.status] = g._count._all;
      totalExams += g._count._all;
    }

    return NextResponse.json({
      users: {
        total: totalUsers,
        active: activeUsers,
        inactive: totalUsers - activeUsers,
        students: studentCount,
        teachers: teacherCount,
        admins: adminCount,
      },
      examinations: {
        total: totalExams,
        byStatus: examByStatus,
      },
      activity: {
        totalAttempts,
        submittedAttempts,
        totalProctoringEvents,
        totalAuditLogs,
      },
      recentAuditLogs,
    });
  } catch (error) {
    return handleApiError(error, "Unable to load administrator statistics.");
  }
}
