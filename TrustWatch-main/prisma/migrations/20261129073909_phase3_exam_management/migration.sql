-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ExamStatus" ADD VALUE 'PUBLISHED';
ALTER TYPE "ExamStatus" ADD VALUE 'IN_PROGRESS';
ALTER TYPE "ExamStatus" ADD VALUE 'UNDER_REVIEW';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "QuestionType" ADD VALUE 'MULTI_SELECT';
ALTER TYPE "QuestionType" ADD VALUE 'SHORT_ANSWER';

-- AlterTable
ALTER TABLE "Examination" ADD COLUMN     "instructions" TEXT;

-- AlterTable
ALTER TABLE "StudentAnswer" ADD COLUMN     "selectedOptionIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
