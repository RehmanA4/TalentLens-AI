import "server-only";

import { z } from "zod";
import { db } from "@/lib/db/client";
import type { Prisma } from "@/generated/prisma/client";

export const campaignInput = z.object({
  title: z.string().trim().min(2).max(160),
  company: z.string().trim().min(2).max(120),
  department: z.string().trim().min(2).max(120),
  location: z.string().trim().min(2).max(160),
  employmentType: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP"]),
  jobDescription: z.string().trim().min(20).max(20_000),
});

export function ownCampaign(workspaceId: string, id: string) {
  return db().hiringCampaign.findUnique({
    where: { workspaceId_id: { workspaceId, id } },
    include: { requirementSets: { where: { approvedAt: { not: null } }, include: { requirements: { orderBy: { displayOrder: "asc" } } }, orderBy: { revision: "desc" }, take: 1 } },
  });
}

export function campaignList(workspaceId: string, take = 50) {
  return db().hiringCampaign.findMany({
    where: { workspaceId }, orderBy: [{ updatedAt: "desc" }, { id: "asc" }], take,
    select: { id: true, title: true, company: true, department: true, location: true, status: true, updatedAt: true },
  });
}

export class CampaignLimit extends Error {}

export async function createCampaign(workspaceId: string, actorId: string, input: z.infer<typeof campaignInput>) {
  return db().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Workspace" WHERE "id" = ${workspaceId}::uuid FOR UPDATE`;
    if (await tx.hiringCampaign.count({ where: { workspaceId, status: { not: "CLOSED" } } }) >= 10) throw new CampaignLimit();
    const campaign = await tx.hiringCampaign.create({ data: { workspaceId, ...input } });
    await tx.auditEvent.create({ data: { workspaceId, actorId, action: "CAMPAIGN_CREATED", entityType: "HiringCampaign", entityId: campaign.id, metadata: { title: campaign.title } } });
    return campaign;
  });
}

export class CampaignError extends Error {
  constructor(public readonly code: string, public readonly status: number, message: string) { super(message); }
}

export function campaignKey(workspaceId: string, campaignId: string) {
  return { workspaceId_id: { workspaceId, id: campaignId } };
}

export async function lockCampaign(tx: Prisma.TransactionClient, workspaceId: string, campaignId: string) {
  await tx.$queryRaw`SELECT "id" FROM "HiringCampaign" WHERE "workspaceId" = ${workspaceId}::uuid AND "id" = ${campaignId}::uuid FOR UPDATE`;
  const campaign = await tx.hiringCampaign.findUnique({ where: campaignKey(workspaceId, campaignId) });
  if (!campaign) throw new CampaignError("NOT_FOUND", 404, "Campaign unavailable.");
  return campaign;
}

export function requireOpen(status: string) {
  if (status === "CLOSED") throw new CampaignError("CAMPAIGN_ARCHIVED", 409, "This campaign is archived.");
}

export const campaignMutation = z.union([
  campaignInput.extend({ updatedAt: z.iso.datetime(), action: z.literal("edit") }).strict(),
  z.strictObject({ updatedAt: z.iso.datetime(), action: z.literal("archive") }),
]);

export const deletionInput = z.strictObject({ updatedAt: z.iso.datetime(), title: z.string().max(160) });

export async function changeCampaign(workspaceId: string, actorId: string, campaignId: string,
  input: z.infer<typeof campaignMutation> | (z.infer<typeof deletionInput> & { action: "delete" }),
) {
  return db().$transaction(async (tx) => {
    const campaign = await lockCampaign(tx, workspaceId, campaignId);
    if (campaign.updatedAt.toISOString() !== input.updatedAt) {
      throw new CampaignError("VERSION_MISMATCH", 409, "This campaign changed. Refresh before trying again.");
    }
    const where = campaignKey(workspaceId, campaignId);
    const auditAction = input.action === "edit" ? "CAMPAIGN_UPDATED" : input.action === "archive" ? "CAMPAIGN_ARCHIVED" : "CAMPAIGN_DELETED";
    if (input.action === "delete") {
      if (input.title !== campaign.title) throw new CampaignError("CONFIRM_TITLE", 422, "Enter the campaign title exactly to confirm deletion.");
      await tx.hiringCampaign.delete({ where });
    } else {
      requireOpen(campaign.status);
      const changed = input.action === "edit" && input.jobDescription !== campaign.jobDescription;
      if (input.action === "edit") {
        const { action: _action, updatedAt: _updatedAt, ...fields } = input;
        void _action;
        void _updatedAt;
        await tx.hiringCampaign.update({ where, data: { ...fields, ...(changed && { jdRevision: { increment: 1 } }) } });
      } else {
        await tx.hiringCampaign.update({ where, data: { status: "CLOSED" } });
      }
      if (changed || input.action === "archive") {
        await tx.jobDescriptionAnalysis.updateMany({ where: { workspaceId, campaignId, status: "ANALYSING" }, data: { status: "STALE", completedAt: new Date() } });
      }
    }
    await tx.auditEvent.create({ data: { workspaceId, actorId, action: auditAction, entityType: "HiringCampaign", entityId: campaignId } });
  });
}
