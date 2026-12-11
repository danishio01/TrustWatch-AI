-- CreateEnum
CREATE TYPE "PaperGenerationStatus" AS ENUM ('QUEUED', 'PROCESSING', 'READY_FOR_REVIEW', 'APPROVED', 'PUBLISHED', 'FAILED');

-- DropIndex
DROP INDEX "GeneratedQuestionPaper_teacherId_idx";

-- AlterTable
ALTER TABLE "GeneratedQuestionPaper" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "errorMessage" TEXT,
ADD COLUMN     "jobId" TEXT,
ADD COLUMN     "status" "PaperGenerationStatus" NOT NULL DEFAULT 'QUEUED',
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL,
ALTER COLUMN "generatedPayload" SET DEFAULT '{}',
ALTER COLUMN "modelUsed" SET DEFAULT '';

-- AlterTable
ALTER TABLE "UploadedStudyMaterial" ADD COLUMN     "fileSizeBytes" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE UNIQUE INDEX "GeneratedQuestionPaper_jobId_key" ON "GeneratedQuestionPaper"("jobId");

-- CreateIndex
CREATE INDEX "GeneratedQuestionPaper_teacherId_status_idx" ON "GeneratedQuestionPaper"("teacherId", "status");
