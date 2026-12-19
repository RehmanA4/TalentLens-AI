-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "WorkspaceRole" AS ENUM ('OWNER', 'REVIEWER');

-- CreateEnum
CREATE TYPE "CampaignStatus" AS ENUM ('DRAFT', 'ACTIVE', 'CLOSED');

-- CreateEnum
CREATE TYPE "EmploymentType" AS ENUM ('FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP');

-- CreateEnum
CREATE TYPE "RequirementPriority" AS ENUM ('REQUIRED', 'PREFERRED');

-- CreateEnum
CREATE TYPE "RecruitmentStage" AS ENUM ('UPLOADED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'HIRED', 'NOT_PROCEEDING');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'REVIEWED');

-- CreateEnum
CREATE TYPE "ProcessingStatus" AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "EvidenceStatus" AS ENUM ('SUPPORTED', 'PARTIALLY_SUPPORTED', 'NOT_DOCUMENTED', 'REQUIRES_VERIFICATION');

-- CreateEnum
CREATE TYPE "PostingPlatform" AS ENUM ('GENERAL_JOB_BOARD', 'LINKEDIN', 'COMPANY_CAREERS');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('CAMPAIGN_CREATED', 'REQUIREMENTS_APPROVED', 'STAGE_CHANGED');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Workspace" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "blindMode" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Workspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceMember" (
    "workspaceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" "WorkspaceRole" NOT NULL,

    CONSTRAINT "WorkspaceMember_pkey" PRIMARY KEY ("workspaceId","userId")
);

-- CreateTable
CREATE TABLE "Session" (
    "tokenHash" TEXT NOT NULL,
    "workspaceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("tokenHash")
);

-- CreateTable
CREATE TABLE "RateWindow" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RateWindow_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "HiringCampaign" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "employmentType" "EmploymentType" NOT NULL,
    "jobDescription" TEXT NOT NULL,
    "jdRevision" INTEGER NOT NULL DEFAULT 1,
    "status" "CampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "HiringCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequirementSet" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "jdRevision" INTEGER NOT NULL,
    "approvedAt" TIMESTAMPTZ(3),
    "approvedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RequirementSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobRequirement" (
    "id" UUID NOT NULL,
    "setId" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "priority" "RequirementPriority" NOT NULL,
    "displayOrder" INTEGER NOT NULL,

    CONSTRAINT "JobRequirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Candidate" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "alias" TEXT NOT NULL,
    "stage" "RecruitmentStage" NOT NULL DEFAULT 'UPLOADED',
    "review" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Candidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CandidateContact" (
    "candidateId" UUID NOT NULL,
    "name" TEXT,
    "email" TEXT,

    CONSTRAINT "CandidateContact_pkey" PRIMARY KEY ("candidateId")
);

-- CreateTable
CREATE TABLE "ResumeDocument" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "candidateId" UUID NOT NULL,
    "originalName" TEXT,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "checksum" TEXT NOT NULL,
    "processing" "ProcessingStatus" NOT NULL DEFAULT 'QUEUED',
    "processingError" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResumeDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResumeSegment" (
    "id" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "page" INTEGER,
    "paragraph" INTEGER,

    CONSTRAINT "ResumeSegment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualificationRun" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "candidateId" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "setId" UUID NOT NULL,
    "status" "ProcessingStatus" NOT NULL DEFAULT 'QUEUED',
    "origin" TEXT,
    "model" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "QualificationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CandidateQualification" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "sourceQuote" TEXT,
    "sourcePage" INTEGER,
    "sourceParagraph" INTEGER,

    CONSTRAINT "CandidateQualification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequirementEvidence" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "setId" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "requirementId" UUID NOT NULL,
    "status" "EvidenceStatus" NOT NULL,
    "explanation" TEXT NOT NULL,
    "verification" TEXT,

    CONSTRAINT "RequirementEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvidenceExcerpt" (
    "id" UUID NOT NULL,
    "evidenceId" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "segmentId" UUID NOT NULL,
    "startOffset" INTEGER NOT NULL,
    "endOffset" INTEGER NOT NULL,
    "quote" TEXT NOT NULL,

    CONSTRAINT "EvidenceExcerpt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InterviewQuestion" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "candidateId" UUID,
    "category" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "discussion" TEXT[],
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InterviewQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobPosting" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "platform" "PostingPlatform" NOT NULL,
    "content" TEXT NOT NULL,
    "reasoning" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "JobPosting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "actorId" UUID,
    "action" "AuditAction" NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" UUID NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "Workspace_expiresAt_idx" ON "Workspace"("expiresAt");

-- CreateIndex
CREATE INDEX "WorkspaceMember_userId_workspaceId_idx" ON "WorkspaceMember"("userId", "workspaceId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "Session_workspaceId_userId_idx" ON "Session"("workspaceId", "userId");

-- CreateIndex
CREATE INDEX "RateWindow_expiresAt_idx" ON "RateWindow"("expiresAt");

-- CreateIndex
CREATE INDEX "HiringCampaign_workspaceId_updatedAt_id_idx" ON "HiringCampaign"("workspaceId", "updatedAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "HiringCampaign_workspaceId_id_key" ON "HiringCampaign"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "RequirementSet_workspaceId_campaignId_id_key" ON "RequirementSet"("workspaceId", "campaignId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "RequirementSet_campaignId_revision_key" ON "RequirementSet"("campaignId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "JobRequirement_setId_id_key" ON "JobRequirement"("setId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "JobRequirement_setId_displayOrder_key" ON "JobRequirement"("setId", "displayOrder");

-- CreateIndex
CREATE INDEX "Candidate_workspaceId_stage_createdAt_idx" ON "Candidate"("workspaceId", "stage", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Candidate_workspaceId_campaignId_id_key" ON "Candidate"("workspaceId", "campaignId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Candidate_campaignId_alias_key" ON "Candidate"("campaignId", "alias");

-- CreateIndex
CREATE INDEX "ResumeDocument_workspaceId_processing_idx" ON "ResumeDocument"("workspaceId", "processing");

-- CreateIndex
CREATE UNIQUE INDEX "ResumeDocument_workspaceId_campaignId_candidateId_id_key" ON "ResumeDocument"("workspaceId", "campaignId", "candidateId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ResumeDocument_campaignId_checksum_key" ON "ResumeDocument"("campaignId", "checksum");

-- CreateIndex
CREATE UNIQUE INDEX "ResumeSegment_documentId_id_key" ON "ResumeSegment"("documentId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ResumeSegment_documentId_ordinal_key" ON "ResumeSegment"("documentId", "ordinal");

-- CreateIndex
CREATE INDEX "QualificationRun_candidateId_setId_createdAt_idx" ON "QualificationRun"("candidateId", "setId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "QualificationRun_id_setId_documentId_key" ON "QualificationRun"("id", "setId", "documentId");

-- CreateIndex
CREATE INDEX "CandidateQualification_runId_idx" ON "CandidateQualification"("runId");

-- CreateIndex
CREATE INDEX "RequirementEvidence_setId_requirementId_idx" ON "RequirementEvidence"("setId", "requirementId");

-- CreateIndex
CREATE UNIQUE INDEX "RequirementEvidence_id_documentId_key" ON "RequirementEvidence"("id", "documentId");

-- CreateIndex
CREATE UNIQUE INDEX "RequirementEvidence_runId_requirementId_key" ON "RequirementEvidence"("runId", "requirementId");

-- CreateIndex
CREATE INDEX "EvidenceExcerpt_evidenceId_idx" ON "EvidenceExcerpt"("evidenceId");

-- CreateIndex
CREATE INDEX "EvidenceExcerpt_documentId_segmentId_idx" ON "EvidenceExcerpt"("documentId", "segmentId");

-- CreateIndex
CREATE INDEX "InterviewQuestion_workspaceId_campaignId_candidateId_idx" ON "InterviewQuestion"("workspaceId", "campaignId", "candidateId");

-- CreateIndex
CREATE INDEX "JobPosting_workspaceId_campaignId_updatedAt_idx" ON "JobPosting"("workspaceId", "campaignId", "updatedAt");

-- CreateIndex
CREATE INDEX "AuditEvent_workspaceId_createdAt_id_idx" ON "AuditEvent"("workspaceId", "createdAt", "id");

-- AddForeignKey
ALTER TABLE "WorkspaceMember" ADD CONSTRAINT "WorkspaceMember_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceMember" ADD CONSTRAINT "WorkspaceMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_workspaceId_userId_fkey" FOREIGN KEY ("workspaceId", "userId") REFERENCES "WorkspaceMember"("workspaceId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HiringCampaign" ADD CONSTRAINT "HiringCampaign_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequirementSet" ADD CONSTRAINT "RequirementSet_workspaceId_campaignId_fkey" FOREIGN KEY ("workspaceId", "campaignId") REFERENCES "HiringCampaign"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobRequirement" ADD CONSTRAINT "JobRequirement_setId_fkey" FOREIGN KEY ("setId") REFERENCES "RequirementSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Candidate" ADD CONSTRAINT "Candidate_workspaceId_campaignId_fkey" FOREIGN KEY ("workspaceId", "campaignId") REFERENCES "HiringCampaign"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateContact" ADD CONSTRAINT "CandidateContact_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "Candidate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResumeDocument" ADD CONSTRAINT "ResumeDocument_workspaceId_campaignId_candidateId_fkey" FOREIGN KEY ("workspaceId", "campaignId", "candidateId") REFERENCES "Candidate"("workspaceId", "campaignId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResumeSegment" ADD CONSTRAINT "ResumeSegment_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "ResumeDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualificationRun" ADD CONSTRAINT "QualificationRun_workspaceId_campaignId_candidateId_docume_fkey" FOREIGN KEY ("workspaceId", "campaignId", "candidateId", "documentId") REFERENCES "ResumeDocument"("workspaceId", "campaignId", "candidateId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualificationRun" ADD CONSTRAINT "QualificationRun_workspaceId_campaignId_candidateId_fkey" FOREIGN KEY ("workspaceId", "campaignId", "candidateId") REFERENCES "Candidate"("workspaceId", "campaignId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualificationRun" ADD CONSTRAINT "QualificationRun_workspaceId_campaignId_setId_fkey" FOREIGN KEY ("workspaceId", "campaignId", "setId") REFERENCES "RequirementSet"("workspaceId", "campaignId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateQualification" ADD CONSTRAINT "CandidateQualification_runId_fkey" FOREIGN KEY ("runId") REFERENCES "QualificationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequirementEvidence" ADD CONSTRAINT "RequirementEvidence_runId_setId_documentId_fkey" FOREIGN KEY ("runId", "setId", "documentId") REFERENCES "QualificationRun"("id", "setId", "documentId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequirementEvidence" ADD CONSTRAINT "RequirementEvidence_setId_requirementId_fkey" FOREIGN KEY ("setId", "requirementId") REFERENCES "JobRequirement"("setId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvidenceExcerpt" ADD CONSTRAINT "EvidenceExcerpt_evidenceId_documentId_fkey" FOREIGN KEY ("evidenceId", "documentId") REFERENCES "RequirementEvidence"("id", "documentId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvidenceExcerpt" ADD CONSTRAINT "EvidenceExcerpt_documentId_segmentId_fkey" FOREIGN KEY ("documentId", "segmentId") REFERENCES "ResumeSegment"("documentId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterviewQuestion" ADD CONSTRAINT "InterviewQuestion_workspaceId_campaignId_fkey" FOREIGN KEY ("workspaceId", "campaignId") REFERENCES "HiringCampaign"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterviewQuestion" ADD CONSTRAINT "InterviewQuestion_workspaceId_campaignId_candidateId_fkey" FOREIGN KEY ("workspaceId", "campaignId", "candidateId") REFERENCES "Candidate"("workspaceId", "campaignId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobPosting" ADD CONSTRAINT "JobPosting_workspaceId_campaignId_fkey" FOREIGN KEY ("workspaceId", "campaignId") REFERENCES "HiringCampaign"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EvidenceExcerpt" ADD CONSTRAINT "evidence_excerpt_valid_bounds" CHECK ("startOffset" >= 0 AND "endOffset" > "startOffset");
