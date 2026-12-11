-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "RiskLevel" ADD VALUE 'NORMAL';
ALTER TYPE "RiskLevel" ADD VALUE 'CRITICAL';

-- AlterTable
ALTER TABLE "Intervention" ADD COLUMN     "idempotencyKey" TEXT;

-- AlterTable
ALTER TABLE "ProctoringEvent" ADD COLUMN     "clientEventId" TEXT,
ADD COLUMN     "durationMs" INTEGER,
ADD COLUMN     "serverReceivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "SuspicionScore" ADD COLUMN     "algorithmVersion" TEXT NOT NULL DEFAULT 'v1.0.0',
ADD COLUMN     "calculationDetails" JSONB NOT NULL DEFAULT '{}';

-- CreateIndex
CREATE UNIQUE INDEX "Intervention_idempotencyKey_key" ON "Intervention"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "ProctoringEvent_clientEventId_key" ON "ProctoringEvent"("clientEventId");
