CREATE TABLE "AgentRun" (
  "id" UUID NOT NULL PRIMARY KEY,
  "workspaceId" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "instruction" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "model" TEXT,
  "jdRevision" INTEGER NOT NULL,
  "requirementSetId" UUID,
  "candidateIds" UUID[] DEFAULT ARRAY[]::UUID[],
  "steps" JSONB NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "recoveryUsed" BOOLEAN NOT NULL DEFAULT false,
  "approvedById" UUID,
  "approvedAt" TIMESTAMPTZ(3),
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "leaseUntil" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "AgentRun_workspaceId_campaignId_fkey"
    FOREIGN KEY ("workspaceId","campaignId") REFERENCES "HiringCampaign"("workspaceId","id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AgentRun_workspaceId_campaignId_createdAt_idx" ON "AgentRun"("workspaceId","campaignId","createdAt");
