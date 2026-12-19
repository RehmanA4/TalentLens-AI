import "server-only";
import { z } from "zod";
import { db } from "@/lib/db/client";
import type { Prisma } from "@/generated/prisma/client";
import { campaignKey, CampaignError, lockCampaign, requireOpen } from "./data";
import { criterion, groundAnalysis, persistedAnalysisSchema, protectedCriterion, type GroundedAnalysis } from "./jd-schema";

const draftToken = z.strictObject({ setId: z.uuid(), version: z.number().int().positive() });
export const reviewCommand = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("add"), draft: draftToken.nullable(), jdRevision: z.number().int().positive(), value: criterion }),
  z.strictObject({ action: z.literal("edit"), draft: draftToken, id: z.uuid(), value: criterion }),
  z.strictObject({ action: z.literal("review"), draft: draftToken, id: z.uuid() }),
  z.strictObject({ action: z.literal("remove"), draft: draftToken, id: z.uuid() }),
  z.strictObject({ action: z.literal("approve"), draft: draftToken }),
  z.strictObject({ action: z.literal("import"), draft: draftToken.nullable(), analysisId: z.uuid() }),
]);

export function currentDraft(tx: Prisma.TransactionClient, workspaceId: string, campaignId: string, jdRevision: number) {
  return tx.requirementSet.findFirst({
    where: { workspaceId, campaignId, jdRevision, approvedAt: null }, orderBy: { revision: "desc" },
    include: { requirements: { orderBy: { displayOrder: "asc" } } },
  });
}

async function newDraft(tx: Prisma.TransactionClient, workspaceId: string, campaignId: string, jdRevision: number, sourceProvider?: string) {
  const previous = await tx.requirementSet.aggregate({ where: { workspaceId, campaignId }, _max: { revision: true } });
  return tx.requirementSet.create({ data: { workspaceId, campaignId, jdRevision, sourceProvider, revision: (previous._max.revision ?? 0) + 1 } });
}

function extractedEntries(setId: string, result: GroundedAnalysis): Prisma.JobRequirementCreateManyInput[] {
  return result.requirements.map(({ excerpt, line, ...item }, displayOrder) => ({
    ...item, setId, displayOrder, origin: "AI_EXTRACTED", sourceExcerpt: excerpt, sourceLine: line,
  }));
}

export async function createAnalysisDraft(tx: Prisma.TransactionClient, workspaceId: string, campaignId: string, jdRevision: number, result: GroundedAnalysis, provider: string) {
  if (!result.requirements.length || await currentDraft(tx, workspaceId, campaignId, jdRevision)) return;
  const draft = await newDraft(tx, workspaceId, campaignId, jdRevision, provider);
  await tx.jobRequirement.createMany({ data: extractedEntries(draft.id, result) });
}

export async function changeRequirements(workspaceId: string, actorId: string, campaignId: string, command: z.infer<typeof reviewCommand>) {
  await db().$transaction(async (tx) => {
    const campaign = await lockCampaign(tx, workspaceId, campaignId);
    requireOpen(campaign.status);
    const current = await currentDraft(tx, workspaceId, campaignId, campaign.jdRevision);
    if ((current?.id ?? null) !== (command.draft?.setId ?? null) || current?.version !== command.draft?.version ||
      (command.action === "add" && command.jdRevision !== campaign.jdRevision)) {
      throw new CampaignError("VERSION_MISMATCH", 409, "The draft changed. Refresh and review the latest set.");
    }
    if ("value" in command && [command.value.title, command.value.description].some((value) => protectedCriterion.test(value))) {
      throw new CampaignError("PERSONAL_CRITERION", 422, "Enter a job-related qualification without personal or protected characteristics.");
    }
    if (command.action === "import") {
      const analysis = await tx.jobDescriptionAnalysis.findFirst({
        where: { id: command.analysisId, workspaceId, campaignId, jdRevision: campaign.jdRevision, status: "COMPLETED" },
      });
      const parsed = persistedAnalysisSchema.safeParse(analysis?.result);
      const result = parsed.success && groundAnalysis(parsed.data, campaign.jobDescription);
      if (!analysis || !result || !result.requirements.length) throw new CampaignError("ANALYSIS_UNAVAILABLE", 409, "No current extracted requirements are available.");
      const set = current ?? await newDraft(tx, workspaceId, campaignId, campaign.jdRevision);
      if (current) await tx.jobRequirement.deleteMany({ where: { setId: set.id } });
      await tx.jobRequirement.createMany({ data: extractedEntries(set.id, result) });
      await tx.requirementSet.update({ where: { id: set.id }, data: { sourceProvider: analysis.provider, version: { increment: 1 } } });
    } else if (command.action === "add") {
      if ((current?.requirements.length ?? 0) >= 12) throw new CampaignError("REQUIREMENT_LIMIT", 422, "A draft can contain up to 12 requirements.");
      const set = current ?? await newDraft(tx, workspaceId, campaignId, campaign.jdRevision);
      const displayOrder = (current?.requirements.at(-1)?.displayOrder ?? -1) + 1;
      await tx.jobRequirement.create({ data: { ...command.value, setId: set.id, displayOrder } });
      await tx.requirementSet.update({ where: { id: set.id }, data: { version: { increment: 1 } } });
    } else {
      if (!current) throw new CampaignError("DRAFT_UNAVAILABLE", 409, "Create a draft before reviewing requirements.");
      if (command.action === "approve") {
        if (!current.requirements.length || current.requirements.some((item) => !item.reviewedAt ||
          protectedCriterion.test(item.description) || protectedCriterion.test(item.title ?? ""))) {
          throw new CampaignError("REVIEW_REQUIRED", 422, "Review every requirement before approving a non-empty set.");
        }
        await tx.requirementSet.update({ where: { id: current.id }, data: { approvedAt: new Date(), approvedById: actorId, version: { increment: 1 } } });
        await tx.hiringCampaign.update({ where: campaignKey(workspaceId, campaignId), data: { status: "ACTIVE" } });
      } else {
        const requirement = current.requirements.find((item) => item.id === command.id);
        if (!requirement) throw new CampaignError("NOT_FOUND", 404, "Requirement unavailable.");
        const where = { id: requirement.id };
        if (command.action === "remove") await tx.jobRequirement.delete({ where });
        if (command.action === "review") await tx.jobRequirement.update({ where, data: { reviewedAt: new Date() } });
        if (command.action === "edit") {
          const changedText = command.value.title !== requirement.title || command.value.description !== requirement.description;
          await tx.jobRequirement.update({ where, data: {
            ...command.value, origin: "RECRUITER_EDITED", reviewedAt: null,
            ...(changedText && { sourceExcerpt: null, sourceLine: null, clarification: null }),
          } });
        }
        await tx.requirementSet.update({ where: { id: current.id }, data: { version: { increment: 1 } } });
      }
    }
    await tx.auditEvent.create({ data: {
      workspaceId, actorId, entityType: "HiringCampaign", entityId: campaignId,
      action: command.action === "approve" ? "REQUIREMENTS_APPROVED" : "REQUIREMENTS_UPDATED",
      metadata: { operation: command.action },
    } });
  });
}
