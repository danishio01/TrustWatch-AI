-- AlterTable
ALTER TABLE "Evaluation" ADD COLUMN     "aiPayload" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "confidence" DOUBLE PRECISION,
ADD COLUMN     "needsHumanReview" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Examination" ADD COLUMN     "evaluationJobStatus" TEXT NOT NULL DEFAULT 'IDLE',
ADD COLUMN     "similarityThreshold" DOUBLE PRECISION NOT NULL DEFAULT 0.65;

-- CreateTable
CREATE TABLE "SimilarityReport" (
    "id" TEXT NOT NULL,
    "examinationId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "attemptAId" TEXT NOT NULL,
    "attemptBId" TEXT NOT NULL,
    "lexicalScore" DOUBLE PRECISION NOT NULL,
    "semanticScore" DOUBLE PRECISION NOT NULL,
    "combinedScore" DOUBLE PRECISION NOT NULL,
    "matchingPassages" JSONB NOT NULL DEFAULT '[]',
    "explanation" TEXT,
    "flagged" BOOLEAN NOT NULL DEFAULT false,
    "thresholdUsed" DOUBLE PRECISION NOT NULL DEFAULT 0.65,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SimilarityReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SimilarityReport_examinationId_flagged_idx" ON "SimilarityReport"("examinationId", "flagged");

-- CreateIndex
CREATE UNIQUE INDEX "SimilarityReport_examinationId_questionId_attemptAId_attemp_key" ON "SimilarityReport"("examinationId", "questionId", "attemptAId", "attemptBId");

-- CreateIndex
CREATE INDEX "Evaluation_needsHumanReview_idx" ON "Evaluation"("needsHumanReview");
