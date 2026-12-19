-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ProcessingStatus" ADD VALUE 'EXTRACTING_TEXT';
ALTER TYPE "ProcessingStatus" ADD VALUE 'EXTRACTING_QUALIFICATIONS';
ALTER TYPE "ProcessingStatus" ADD VALUE 'REQUIRES_ATTENTION';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'RESUME_UPLOADED';
ALTER TYPE "AuditAction" ADD VALUE 'RESUME_PROCESSED';
ALTER TYPE "AuditAction" ADD VALUE 'RESUME_FAILED';
ALTER TYPE "AuditAction" ADD VALUE 'RESUME_DELETED';
ALTER TYPE "AuditAction" ADD VALUE 'CANDIDATE_DELETED';

-- AlterTable
ALTER TABLE "ResumeDocument" ADD COLUMN     "batchId" UUID,
ADD COLUMN     "extractAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "leaseId" UUID,
ADD COLUMN     "leaseUntil" TIMESTAMPTZ(3),
ADD COLUMN     "parseAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "parserVersion" TEXT,
ADD COLUMN     "processedAt" TIMESTAMPTZ(3),
ADD COLUMN     "sensitiveFound" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "QualificationRun" ADD COLUMN     "extractionVersion" TEXT,
ADD COLUMN     "profile" JSONB,
ADD COLUMN     "purpose" TEXT NOT NULL DEFAULT 'REQUIREMENT_MATCH';

-- AlterTable
ALTER TABLE "CandidateQualification" ADD COLUMN     "details" JSONB,
ADD COLUMN     "sourceOrdinal" INTEGER,
ADD COLUMN     "title" TEXT,
ADD COLUMN     "verification" TEXT NOT NULL DEFAULT 'REQUIRES_VERIFICATION';

-- CreateIndex
CREATE INDEX "ResumeDocument_campaignId_batchId_idx" ON "ResumeDocument"("campaignId", "batchId");

-- CreateIndex
CREATE INDEX "ResumeDocument_leaseUntil_idx" ON "ResumeDocument"("leaseUntil");
