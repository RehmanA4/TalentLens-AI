ALTER TYPE "RecruitmentStage" ADD VALUE 'INTERVIEWED';
ALTER TYPE "RecruitmentStage" ADD VALUE 'DECISION_RECORDED';
ALTER TYPE "RecruitmentStage" ADD VALUE 'ARCHIVED';
ALTER TYPE "AuditAction" ADD VALUE 'INTERVIEW_KIT_GENERATED';
ALTER TYPE "AuditAction" ADD VALUE 'INTERVIEW_KIT_EDITED';
ALTER TYPE "AuditAction" ADD VALUE 'INTERVIEW_FEEDBACK_RECORDED';
ALTER TYPE "AuditAction" ADD VALUE 'PIPELINE_UPDATED';

ALTER TABLE "Candidate" ADD COLUMN "pipelineNotes" TEXT, ADD COLUMN "interviewAt" TIMESTAMPTZ(3);

CREATE TABLE "InterviewKit" (
  "id" UUID NOT NULL PRIMARY KEY,
  "workspaceId" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "candidateId" UUID NOT NULL,
  "documentId" UUID NOT NULL,
  "setId" UUID NOT NULL,
  "evidenceRunId" UUID,
  "extractionRunId" UUID NOT NULL,
  "provider" TEXT NOT NULL,
  "model" TEXT,
  "generated" JSONB NOT NULL,
  "edits" JSONB,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "InterviewKit_workspaceId_campaignId_candidateId_documentId_fkey"
    FOREIGN KEY ("workspaceId","campaignId","candidateId","documentId")
    REFERENCES "ResumeDocument"("workspaceId","campaignId","candidateId","id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "InterviewKit_workspaceId_campaignId_setId_fkey"
    FOREIGN KEY ("workspaceId","campaignId","setId")
    REFERENCES "RequirementSet"("workspaceId","campaignId","id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "InterviewKit_workspaceId_campaignId_candidateId_createdAt_idx"
  ON "InterviewKit"("workspaceId","campaignId","candidateId","createdAt");

CREATE TABLE "InterviewFeedback" (
  "id" UUID NOT NULL PRIMARY KEY,
  "workspaceId" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "candidateId" UUID NOT NULL,
  "setId" UUID NOT NULL,
  "completed" BOOLEAN NOT NULL,
  "decision" TEXT,
  "content" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InterviewFeedback_workspaceId_campaignId_candidateId_fkey"
    FOREIGN KEY ("workspaceId","campaignId","candidateId")
    REFERENCES "Candidate"("workspaceId","campaignId","id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "InterviewFeedback_workspaceId_campaignId_setId_fkey"
    FOREIGN KEY ("workspaceId","campaignId","setId")
    REFERENCES "RequirementSet"("workspaceId","campaignId","id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "InterviewFeedback_workspaceId_campaignId_candidateId_create_idx"
  ON "InterviewFeedback"("workspaceId","campaignId","candidateId","createdAt");
