import "server-only";
import { db } from "@/lib/db/client";
import { allowAttempt } from "@/lib/auth/store";
import { AnalysisError } from "@/lib/ai/errors";
import { jdInput, jdSystemPrompt } from "@/lib/ai/prompt";
import { providerConfiguration, requestStructured } from "@/lib/ai/provider";
import { decodeStructured } from "@/lib/ai/structured-output";
import { demoAnalysis } from "@/lib/ai/demo";
import { campaignKey, CampaignError, lockCampaign, requireOpen } from "./data";
import { jdAnalysisSchema, groundAnalysis } from "./jd-schema";
import { createAnalysisDraft } from "./requirement-review";

export async function analysisSnapshot(workspaceId: string, campaignId: string, jdRevision: number) {
  const record = await db().jobDescriptionAnalysis.findFirst({
    where: { workspaceId, campaignId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, jdRevision: true, provider: true, model: true, status: true, phase: true, result: true, errorCode: true, expiresAt: true, completedAt: true },
  });
  if (!record) return null;
  const expired = record.status === "ANALYSING" && record.expiresAt <= new Date();
  const status = record.jdRevision !== jdRevision ? "STALE" : expired ? "FAILED" : record.status;
  return { ...record, status, completedAt: record.completedAt?.toISOString() ?? null,
    expiresAt: record.expiresAt.toISOString(), errorCode: expired ? "TIMEOUT" : record.errorCode };
}

export async function reserveAnalysis(workspaceId: string, campaignId: string, jdRevision: number, provider: ReturnType<typeof providerConfiguration>) {
  return db().$transaction(async (tx) => {
    const campaign = await lockCampaign(tx, workspaceId, campaignId);
    requireOpen(campaign.status);
    if (campaign.jdRevision !== jdRevision) throw new CampaignError("STALE_JD", 409, "Save and reload the current job description before analysing it.");
    const now = new Date();
    const where = { workspaceId, campaignId, status: "ANALYSING" as const };
    if (await tx.jobDescriptionAnalysis.findFirst({ where: { ...where, expiresAt: { gt: now } }, select: { id: true } })) {
      throw new CampaignError("ANALYSIS_RUNNING", 409, "An analysis is already running for this campaign.");
    }
    await tx.jobDescriptionAnalysis.updateMany({ where, data: { status: "FAILED", errorCode: "TIMEOUT", completedAt: now } });
    const expiresAt = new Date(now.getTime() + (provider.kind === "fixture" ? 30_000 : provider.timeout + 15_000));
    const run = await tx.jobDescriptionAnalysis.create({
      data: { workspaceId, campaignId, jdRevision, expiresAt, provider: provider.kind, model: provider.model },
    });
    return { run, description: campaign.jobDescription };
  });
}

export async function analyseCampaign(workspaceId: string, actorId: string, campaignId: string, jdRevision: number, cancellation?: AbortSignal) {
  const campaign = await db().hiringCampaign.findUnique({ where: campaignKey(workspaceId, campaignId), select: { status: true } });
  if (!campaign) throw new CampaignError("NOT_FOUND", 404, "Campaign unavailable.");
  requireOpen(campaign.status);
  const provider = providerConfiguration();
  const fixture = provider.kind === "fixture";
  if (!(await allowAttempt("jd-analysis", workspaceId, 10 * 60_000, fixture ? 15 : 8)) ||
    (!fixture && !(await allowAttempt("jd-live", "global", 60 * 60_000, 60)))) {
    throw new CampaignError("RATE_LIMIT", 429, "This analysis limit has been reached. Try again in the next rate window.");
  }
  const { run, description } = await reserveAnalysis(workspaceId, campaignId, jdRevision, provider);
  const pending = { id: run.id, workspaceId, campaignId, status: "ANALYSING" as const };
  async function phase(value: string) {
    if (cancellation?.aborted) throw new AnalysisError("CANCELLED");
    const update = await db().jobDescriptionAnalysis.updateMany({ where: pending, data: { phase: value } });
    if (!update.count) throw new CampaignError("STALE_JD", 409, "The campaign changed during analysis.");
  }
  try {
    await phase("REQUESTING");
    const raw = await requestStructured(provider, {
      system: jdSystemPrompt, user: jdInput(description), schema: jdAnalysisSchema, fixture: () => demoAnalysis(description),
    }, cancellation);
    await phase("VALIDATING");
    const result = groundAnalysis(decodeStructured(raw, jdAnalysisSchema), description);
    if (!result) throw new AnalysisError("INVALID_OUTPUT");
    await phase("SAVING");
    await db().$transaction(async (tx) => {
      const latest = await lockCampaign(tx, workspaceId, campaignId);
      if (latest.jdRevision !== jdRevision || latest.status === "CLOSED") throw new CampaignError("STALE_JD", 409, "The campaign changed during analysis.");
      const completed = await tx.jobDescriptionAnalysis.updateMany({
        where: { ...pending, expiresAt: { gt: new Date() } },
        data: { status: "COMPLETED", result, completedAt: new Date() },
      });
      if (!completed.count) throw new AnalysisError("TIMEOUT");
      await createAnalysisDraft(tx, workspaceId, campaignId, jdRevision, result, provider.kind);
      await tx.auditEvent.create({ data: {
        workspaceId, actorId, action: "JD_ANALYSIS_COMPLETED", entityType: "HiringCampaign", entityId: campaignId,
        metadata: { provider: provider.kind, jdRevision },
      } });
    });
    return { id: run.id };
  } catch (error) {
    const failure = error instanceof AnalysisError || error instanceof CampaignError ? error : new AnalysisError("PROVIDER_UNAVAILABLE");
    await db().$transaction(async (tx) => {
      const update = await tx.jobDescriptionAnalysis.updateMany({
        where: pending, data: { status: "FAILED", errorCode: failure.code, completedAt: new Date() },
      });
      if (update.count) await tx.auditEvent.create({ data: {
        workspaceId, actorId, action: "JD_ANALYSIS_FAILED", entityType: "HiringCampaign", entityId: campaignId,
        metadata: { code: failure.code },
      } });
    });
    throw failure;
  }
}
