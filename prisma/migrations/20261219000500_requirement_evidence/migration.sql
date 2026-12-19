ALTER TYPE "AuditAction" ADD VALUE 'EVIDENCE_COMPLETED';
ALTER TYPE "AuditAction" ADD VALUE 'EVIDENCE_FAILED';
ALTER TYPE "AuditAction" ADD VALUE 'CANDIDATE_REVIEW_UPDATED';

ALTER TABLE "Candidate"
  ADD COLUMN "reviewNotes" TEXT,
  ADD COLUMN "decisionNotes" TEXT,
  ADD COLUMN "reviewedSetId" UUID;

ALTER TABLE "QualificationRun"
  ADD COLUMN "leaseUntil" TIMESTAMPTZ(3),
  ADD COLUMN "errorCode" TEXT;

ALTER TABLE "RequirementEvidence"
  ADD COLUMN "qualificationIds" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  ADD COLUMN "reviewedAt" TIMESTAMPTZ(3),
  ADD COLUMN "flagged" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "QualificationRun_purpose_status_leaseUntil_idx"
  ON "QualificationRun"("purpose", "status", "leaseUntil");
