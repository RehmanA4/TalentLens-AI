-- CreateEnum
CREATE TYPE "JdAnalysisStatus" AS ENUM ('ANALYSING', 'COMPLETED', 'FAILED', 'STALE');

-- CreateEnum
CREATE TYPE "RequirementOrigin" AS ENUM ('AI_EXTRACTED', 'RECRUITER_CREATED', 'RECRUITER_EDITED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'CAMPAIGN_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'CAMPAIGN_ARCHIVED';
ALTER TYPE "AuditAction" ADD VALUE 'CAMPAIGN_DELETED';
ALTER TYPE "AuditAction" ADD VALUE 'JD_ANALYSIS_COMPLETED';
ALTER TYPE "AuditAction" ADD VALUE 'JD_ANALYSIS_FAILED';
ALTER TYPE "AuditAction" ADD VALUE 'REQUIREMENTS_UPDATED';

-- AlterTable
ALTER TABLE "RequirementSet" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "JobRequirement" ADD COLUMN     "clarification" TEXT,
ADD COLUMN     "origin" "RequirementOrigin" NOT NULL DEFAULT 'RECRUITER_CREATED',
ADD COLUMN     "reviewedAt" TIMESTAMPTZ(3),
ADD COLUMN     "sourceExcerpt" TEXT,
ADD COLUMN     "sourceLine" INTEGER,
ADD COLUMN     "title" TEXT;

-- CreateTable
CREATE TABLE "JobDescriptionAnalysis" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "jdRevision" INTEGER NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT,
    "status" "JdAnalysisStatus" NOT NULL DEFAULT 'ANALYSING',
    "phase" TEXT NOT NULL DEFAULT 'PREPARING',
    "result" JSONB,
    "errorCode" TEXT,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "JobDescriptionAnalysis_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "JobDescriptionAnalysis_workspaceId_campaignId_createdAt_idx" ON "JobDescriptionAnalysis"("workspaceId", "campaignId", "createdAt");

-- AddForeignKey
ALTER TABLE "JobDescriptionAnalysis" ADD CONSTRAINT "JobDescriptionAnalysis_workspaceId_campaignId_fkey" FOREIGN KEY ("workspaceId", "campaignId") REFERENCES "HiringCampaign"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
