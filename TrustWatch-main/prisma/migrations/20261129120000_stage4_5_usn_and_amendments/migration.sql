-- Safe non-destructive migration for Stage 4 (Evaluation Amendments) & Stage 5 (USN rename)

ALTER TYPE "EvaluationStatus" ADD VALUE IF NOT EXISTS 'AMENDED';

ALTER TABLE "StudentProfile" RENAME COLUMN "rollNumber" TO "usn";
ALTER INDEX "StudentProfile_rollNumber_key" RENAME TO "StudentProfile_usn_key";

CREATE TABLE "EvaluationAmendment" (
    "id" TEXT NOT NULL,
    "evaluationId" TEXT NOT NULL,
    "amendedById" TEXT NOT NULL,
    "originalScore" DOUBLE PRECISION NOT NULL,
    "correctedScore" DOUBLE PRECISION NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvaluationAmendment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EvaluationAmendment_evaluationId_createdAt_idx" ON "EvaluationAmendment"("evaluationId", "createdAt");
CREATE INDEX "EvaluationAmendment_amendedById_idx" ON "EvaluationAmendment"("amendedById");

ALTER TABLE "EvaluationAmendment" ADD CONSTRAINT "EvaluationAmendment_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "Evaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EvaluationAmendment" ADD CONSTRAINT "EvaluationAmendment_amendedById_fkey" FOREIGN KEY ("amendedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
