import "server-only";
import type { z } from "zod";
import type { JobPosting, Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db/client";
import { allowAttempt } from "@/lib/auth/store";
import { providerConfiguration } from "@/lib/ai/provider";
import { requestGrounded } from "@/lib/ai/grounded-request";
import { CampaignError, lockCampaign, ownCampaign, requireOpen } from "@/features/campaigns/data";
import {
  channels, detailsSchema, fixturePlan, groundPlan, planSchema, postingPrompt, postingSources, renderPosting,
  unsafeText, type Configuration, type Platform, type saveSchema,
} from "./model";
import { recommendPlatforms } from "./platforms";

async function currentSnapshot(tx: Prisma.TransactionClient, workspaceId: string, campaignId: string) {
  const campaign = await lockCampaign(tx, workspaceId, campaignId);
  requireOpen(campaign.status);
  const set = await tx.requirementSet.findFirst({
    where: { workspaceId, campaignId, approvedAt: { not: null } }, orderBy: { revision: "desc" },
    include: { requirements: { orderBy: { displayOrder: "asc" } } },
  });
  if (campaign.status !== "ACTIVE" || set?.jdRevision !== campaign.jdRevision || !set.requirements.length) {
    throw new CampaignError("APPROVAL_REQUIRED", 409, "Approve the requirements for the current job description before generating a posting.");
  }
  return { campaign, set };
}
export function draftView(record: JobPosting, jdRevision: number, currentSetId: string | null) {
  const parsed = detailsSchema.safeParse(record.details);
  return {
    id: record.id, jdRevision: record.jdRevision, status: parsed.data?.status ?? "DRAFT",
    stale: record.jdRevision !== jdRevision || record.requirementSetId !== currentSetId,
    provider: record.provider, model: record.model, createdAt: record.createdAt.toISOString(), updatedAt: record.updatedAt.toISOString(),
    configuration: parsed.data?.configuration ?? null, missing: parsed.data?.missing ?? [],
    recommendations: parsed.data?.recommendations ?? [],
    variants: parsed.data?.variants ?? [{ platform: record.platform as Platform, generated: record.content, edited: null }],
  };
}
export async function studioCampaign(workspaceId: string, campaignId: string, postingId?: string) {
  const campaign = await ownCampaign(workspaceId, campaignId);
  if (!campaign) throw new CampaignError("NOT_FOUND", 404, "Campaign unavailable.");
  const approved = campaign.requirementSets[0];
  const ready = campaign.status === "ACTIVE" && approved?.jdRevision === campaign.jdRevision && approved.requirements.length > 0;
  const records = await db().jobPosting.findMany({
    where: { workspaceId, campaignId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 20,
  });
  if (postingId && !records.some(item => item.id === postingId)) {
    const linked = await db().jobPosting.findFirst({ where: { workspaceId, campaignId, id: postingId } });
    if (linked) records.push(linked);
  }
  return { id: campaign.id, title: campaign.title, company: campaign.company, department: campaign.department, location: campaign.location,
    employmentType: campaign.employmentType, jobDescription: campaign.jobDescription, ready, jdRevision: campaign.jdRevision,
    requirements: ready ? approved.requirements.map(({ id, description, priority }) => ({ id, description, priority })) : [],
    drafts: records.map(record => draftView(record, campaign.jdRevision, ready ? approved.id : null)),
  };
}
export async function generatePosting(workspaceId: string, actorId: string, campaignId: string, config: Configuration, signal?: AbortSignal, expectedSetId?: string) {
  const { campaign, set } = await db().$transaction(tx => currentSnapshot(tx, workspaceId, campaignId));
  if (expectedSetId && set.id !== expectedSetId) throw new CampaignError("AGENT_SCOPE_CHANGED", 409, "The approved requirements changed. Create a new plan.");
  if ([...Object.values(config), campaign.title, campaign.company, campaign.location, campaign.department,
    ...set.requirements.flatMap(({ title, description }) => [title ?? "", description])].some(unsafeText)) {
    throw new CampaignError("UNSAFE_POSTING", 422, "Remove irrelevant personal criteria or embedded instructions before drafting.");
  }
  const provider = providerConfiguration();
  if (!(await allowAttempt("posting-generation", workspaceId, 10 * 60_000, 12)) ||
    (provider.kind !== "fixture" && !(await allowAttempt("posting-live", "global", 60 * 60_000, 60)))) {
    throw new CampaignError("RATE_LIMIT", 429, "Posting generation limit reached. Try again shortly.");
  }
  const sources = postingSources(campaign, set.requirements, config);
  const plan = await requestGrounded(provider, {
    system: postingPrompt,
    user: JSON.stringify({ tone: config.tone, overviewCandidates: sources.overviews, responsibilityCandidates: sources.duties,
      approvedRequirements: sources.requirements }),
    schema: planSchema, fixture: () => fixturePlan(sources),
  }, result => groundPlan(result, sources), signal);
  const variants = (["GENERAL_JOB_BOARD", ...channels] as const).map(platform => ({
    platform, generated: renderPosting(campaign, sources.details, plan, platform), edited: null,
  }));
  const recommendations = recommendPlatforms(campaign, config);
  const details = { status: "DRAFT", configuration: sources.details, missing: sources.missing, recommendations, variants };
  return db().$transaction(async tx => {
    const current = await currentSnapshot(tx, workspaceId, campaignId);
    if (current.set.id !== set.id || current.campaign.jdRevision !== campaign.jdRevision ||
      current.campaign.updatedAt.getTime() !== campaign.updatedAt.getTime()) {
      throw new CampaignError("POSTING_SOURCE_CHANGED", 409, "The campaign changed while generating. Reload and generate a new draft.");
    }
    const record = await tx.jobPosting.create({ data: {
      workspaceId, campaignId, platform: "GENERAL_JOB_BOARD", content: variants[0].generated, reasoning: "Curated platform recommendations",
      jdRevision: campaign.jdRevision, requirementSetId: set.id, provider: provider.kind, model: provider.model, details,
    } });
    await tx.auditEvent.create({ data: { workspaceId, actorId, entityType: "JobPosting", entityId: record.id,
      action: "POSTING_GENERATED", metadata: { campaignId, provider: provider.kind } } });
    return draftView(record, campaign.jdRevision, set.id);
  });
}
export async function savePosting(workspaceId: string, actorId: string, id: string, edit: z.infer<typeof saveSchema>) {
  return db().$transaction(async tx => {
    const record = await tx.jobPosting.findFirst({ where: { workspaceId, id } });
    if (!record) throw new CampaignError("NOT_FOUND", 404, "Draft unavailable.");
    const { campaign, set } = await currentSnapshot(tx, workspaceId, record.campaignId);
    if (record.jdRevision !== campaign.jdRevision || record.requirementSetId !== set.id) {
      throw new CampaignError("STALE_POSTING", 409, "Generate a draft for the current approved requirements before editing.");
    }
    if (unsafeText(edit.content)) throw new CampaignError("UNSAFE_POSTING", 422, "Remove irrelevant personal criteria or embedded instructions before saving.");
    const details = detailsSchema.safeParse(record.details);
    if (!details.success || !details.data.variants.some(item => item.platform === edit.platform)) {
      throw new CampaignError("NOT_FOUND", 404, "Draft variant unavailable.");
    }
    const variants = details.data.variants.map(item => item.platform === edit.platform ? { ...item, edited: edit.content } : item);
    const updated = await tx.jobPosting.updateMany({
      where: { id, workspaceId, updatedAt: new Date(edit.updatedAt) },
      data: { details: { ...details.data, variants }, ...(edit.platform === "GENERAL_JOB_BOARD" && { content: edit.content }) },
    });
    if (!updated.count) throw new CampaignError("POSTING_CHANGED", 409, "Another edit was saved. Reload the draft and try again.");
    await tx.auditEvent.create({ data: { workspaceId, actorId, entityType: "JobPosting", entityId: id,
      action: "POSTING_EDITED", metadata: { platform: edit.platform } } });
    const saved = await tx.jobPosting.findUniqueOrThrow({ where: { id } });
    return draftView(saved, campaign.jdRevision, set.id);
  });
}
