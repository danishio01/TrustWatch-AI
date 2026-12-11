import { NextResponse } from "next/server";
import { z } from "zod";
import { InterventionAction, UserRole } from "@prisma/client";
import { requireApiSession } from "@/lib/auth/guards";
import { executeTeacherIntervention } from "@/server/services/proctoring-service";
import { handleApiError } from "@/lib/http/api-error";

const interventionSchema = z.object({
  attemptId: z.string().min(1),
  action: z.enum(["WARN", "PAUSE", "RESUME", "FORCE_SUBMIT"]),
  reason: z.string().trim().min(3, "Provide a brief reason.").max(500),
  idempotencyKey: z.string().min(4).max(120).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const { session, errorResponse } = await requireApiSession([UserRole.TEACHER]);
  if (errorResponse || !session) {
    return errorResponse!;
  }

  try {
    const { examId } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = interventionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid intervention payload.",
          issues: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const result = await executeTeacherIntervention(
      session.user.id,
      examId,
      parsed.data.attemptId,
      {
        action: parsed.data.action as InterventionAction,
        reason: parsed.data.reason,
        idempotencyKey: parsed.data.idempotencyKey,
      }
    );

    return NextResponse.json(result, {
      status: result.deduplicated ? 200 : 201,
    });
  } catch (error) {
    return handleApiError(error, "Unable to execute intervention.");
  }
}
