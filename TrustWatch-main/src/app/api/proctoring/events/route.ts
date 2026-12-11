import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { proctoringEventSchema } from "@/lib/validations/proctoring";
import { ingestProctoringEvent } from "@/server/services/proctoring-service";
import { handleApiError } from "@/lib/http/api-error";

export async function POST(request: Request) {
  const { session, errorResponse } = await requireApiSession([UserRole.STUDENT]);
  if (errorResponse || !session) {
    return errorResponse!;
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = proctoringEventSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid proctoring event payload." },
        { status: 400 }
      );
    }

    const result = await ingestProctoringEvent(session.user.id, parsed.data);
    return NextResponse.json(result, { status: result.deduplicated ? 200 : 201 });
  } catch (error) {
    return handleApiError(error, "Unable to ingest proctoring event.");
  }
}
