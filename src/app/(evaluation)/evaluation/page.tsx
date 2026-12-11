import { UserRole } from "@prisma/client";
import { requirePageSession } from "@/lib/auth/guards";
import { EvaluationLandingClient } from "@/features/evaluation/evaluation-landing-client";

export default async function EvaluationLandingPage() {
  await requirePageSession([UserRole.TEACHER]);
  return <EvaluationLandingClient />;
}
