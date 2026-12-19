-- Preserve the analysis provider when a review draft becomes an approved snapshot.
ALTER TABLE "RequirementSet" ADD COLUMN "sourceProvider" TEXT;
