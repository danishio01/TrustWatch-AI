import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiSession } from "@/lib/auth/guards";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ materialId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) return errorResponse!;

  const { materialId } = await context.params;
  const material = await prisma.uploadedStudyMaterial.findUnique({
    where: { id: materialId },
    select: { id: true, teacherId: true },
  });

  if (!material) {
    return NextResponse.json({ error: "Material not found." }, { status: 404 });
  }
  if (material.teacherId !== session.user.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  await prisma.uploadedStudyMaterial.delete({ where: { id: materialId } });

  return NextResponse.json({ deleted: true });
}
