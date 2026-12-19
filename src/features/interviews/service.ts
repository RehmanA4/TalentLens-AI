import "server-only";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { InterviewKit, Prisma } from "@/generated/prisma/client";
import { CampaignError, lockCampaign } from "@/features/campaigns/data";
import { matchPurpose } from "@/features/evidence/service";
import { approvedSample } from "@/features/resumes/demo";
import { requestGrounded } from "@/lib/ai/grounded-request";
import { providerConfiguration } from "@/lib/ai/provider";
import { allowAttempt } from "@/lib/auth/store";
import { db } from "@/lib/db/client";
import { fixturePlan, groundKit, interviewPrompt, kitSchema, planSchema, safeInterviewText,
  type KitConfig, type KitContext, type kitEditSchema } from "./model";

export type RecruiterScope = { workspaceId: string; actorId: string };
const latest = [{ createdAt: "desc" }, { id: "desc" }] as const;

async function candidateSources(tx: Prisma.TransactionClient, workspaceId: string, candidateId: string, locked = false) {
  const candidate = await tx.candidate.findFirst({
    where: { id: candidateId, workspaceId }, select: { id: true, campaignId: true, alias: true, stage: true },
  });
  if (!candidate) throw new CampaignError("NOT_FOUND", 404, "Candidate unavailable.");
  const { campaignId } = candidate;
  const campaign = locked ? await lockCampaign(tx, workspaceId, campaignId)
    : await tx.hiringCampaign.findUniqueOrThrow({ where: { workspaceId_id: { workspaceId, id: campaignId } } });
  const set = await tx.requirementSet.findFirst({
    where: { workspaceId, campaignId, approvedAt: { not: null } }, orderBy: { revision: "desc" },
    include: { requirements: { orderBy: { displayOrder: "asc" } } },
  });
  const base = { campaignId, alias: candidate.alias, set: set?.jdRevision === campaign.jdRevision && campaign.status === "ACTIVE" ? set : null };
  const where = { workspaceId, campaignId, candidateId, status: "COMPLETED" as const };
  const extraction = await tx.qualificationRun.findFirst({
    where: { ...where, purpose: "EXTRACTION" }, orderBy: [...latest],
    select: { id: true, documentId: true, qualifications: { orderBy: { id: "asc" }, take: 30,
      select: { sourceQuote: true, sourcePage: true, sourceParagraph: true } }, document: { select: { checksum: true, localSynthetic: true } } },
  });
  const evidence = base.set && extraction ? await tx.qualificationRun.findFirst({
    where: { ...where, purpose: matchPurpose, documentId: extraction.documentId, setId: base.set.id }, orderBy: [...latest],
    select: { id: true, evidence: { orderBy: { requirement: { displayOrder: "asc" } }, select: {
      id: true, requirementId: true, status: true,
      excerpts: { orderBy: { id: "asc" }, take: 2, select: { quote: true, segment: { select: { page: true, paragraph: true } } } },
    } } },
  }) : null;
  return { ...base, extraction, evidence };
}
type CandidateSources = Awaited<ReturnType<typeof candidateSources>>;

function view(record: InterviewKit, source: CandidateSources) {
  const original = kitSchema.parse(record.generated);
  const document = kitSchema.parse(record.edits ?? record.generated);
  const stale = record.setId !== source.set?.id || record.extractionRunId !== source.extraction?.id ||
    record.evidenceRunId !== (source.evidence?.id ?? null);
  return {
    id: record.id, candidateId: record.candidateId, campaignId: record.campaignId, provider: record.provider, model: record.model,
    createdAt: record.createdAt.toISOString(), updatedAt: record.updatedAt.toISOString(), stale, document, original,
  };
}

export async function listInterviewKits(workspaceId: string, candidateId: string, kitId?: string) {
  return db().$transaction(async tx => {
    const source = await candidateSources(tx, workspaceId, candidateId);
    const records = await tx.interviewKit.findMany({ where: { workspaceId, candidateId }, orderBy: [...latest], take: 20 });
    if (kitId && !records.some(item => item.id === kitId)) {
      const linked = await tx.interviewKit.findFirst({ where: { workspaceId, candidateId, id: kitId } });
      if (linked) records.push(linked);
    }
    return { alias: source.alias, campaignId: source.campaignId,
      ready: Boolean(source.set?.requirements.length && source.extraction && (source.extraction.document.localSynthetic || approvedSample(source.extraction.document.checksum))),
      kits: records.map(record => view(record, source)) };
  }, { isolationLevel: "RepeatableRead" });
}

export async function getInterviewKit(workspaceId: string, kitId: string) {
  return db().$transaction(async tx => {
    const record = await tx.interviewKit.findFirst({ where: { workspaceId, id: kitId } });
    if (!record) throw new CampaignError("NOT_FOUND", 404, "Interview kit unavailable.");
    return view(record, await candidateSources(tx, workspaceId, record.candidateId));
  }, { isolationLevel: "RepeatableRead" });
}

export async function generateInterviewKit(scope: RecruiterScope, candidateId: string, config: KitConfig, signal?: AbortSignal, expectedSetId?: string) {
  const { workspaceId, actorId } = scope;
  const snapshot = await db().$transaction(tx => candidateSources(tx, workspaceId, candidateId), { isolationLevel: "RepeatableRead" });
  const { set, extraction, evidence, campaignId } = snapshot;
  if (expectedSetId && set?.id !== expectedSetId) throw new CampaignError("AGENT_SCOPE_CHANGED", 409, "The approved requirements changed. Create a new plan.");
  if (!set?.requirements.length || !extraction) {
    throw new CampaignError("INTERVIEW_SOURCE_REQUIRED", 409, "Approve the current job requirements and process the candidate’s resume first.");
  }
  if (!extraction.document.localSynthetic && !approvedSample(extraction.document.checksum)) {
    throw new CampaignError("SYNTHETIC_ONLY", 422, "Interview generation currently uses the bundled synthetic resumes.");
  }
  const requirements = set.requirements.map(item => ({
    id: item.id, title: item.title ?? item.description, description: item.description, priority: item.priority,
  }));
  if (requirements.some(item => !safeInterviewText(item.title + " " + item.description))) {
    throw new CampaignError("UNSAFE_INTERVIEW_REQUIREMENTS", 422, "Review the approved job-related requirements before generation.");
  }
  const linked = (evidence?.evidence ?? []).flatMap(row => row.excerpts.map(item => ({
    requirementId: row.requirementId, evidenceId: row.id, quote: item.quote, ...item.segment,
  })));
  const qualifications = extraction.qualifications.filter(item => item.sourceQuote).map(item => ({
    requirementId: null, evidenceId: null, quote: item.sourceQuote!, page: item.sourcePage, paragraph: item.sourceParagraph,
  }));
  const seen = new Set<string>();
  const sources = [...linked, ...qualifications].filter(item => {
    const key = JSON.stringify([item.requirementId, item.quote, item.page, item.paragraph]);
    if (seen.has(key) || !safeInterviewText(item.quote) || item.quote.length > 1500) return false;
    seen.add(key);
    return true;
  }).slice(0, 24).map((item, index) => ({ ...item, id: index + 1 }));
  const context: KitContext = { requirements, sources, statuses: Object.fromEntries((evidence?.evidence ?? []).map(row => [row.requirementId, row.status])) };
  const provider = extraction.document.localSynthetic ? null : providerConfiguration();
  const origin = provider?.kind ?? "local_synthetic";
  if (!(await allowAttempt("interview-generation", workspaceId, 10 * 60_000, 12)) ||
      (provider && provider.kind !== "fixture" && !(await allowAttempt("interview-live", "global", 60 * 60_000, 60)))) {
    throw new CampaignError("RATE_LIMIT", 429, "Interview generation limit reached. Try again shortly.");
  }
  const requirementIndex = new Map(requirements.map((item, index) => [item.id, index + 1]));
  const generated = provider ? await requestGrounded(provider, {
    system: interviewPrompt, schema: planSchema, fixture: () => fixturePlan(config, context),
    user: JSON.stringify({
      focus: config.focus, duration: config.duration,
      requirements: requirements.map(({ id, description, priority }, index) => ({
        id: index + 1, description, priority, evidenceStatus: context.statuses[id] ?? "NO_CURRENT_ASSESSMENT",
      })),
      sources: sources.map(({ id, requirementId, quote }) => ({ id, quote, requirement: requirementId ? requirementIndex.get(requirementId) : null })),
    }),
  }, result => groundKit(result, config, context, randomUUID), signal)
    : groundKit(planSchema.parse(fixturePlan(config, context)), config, context, randomUUID);
  return db().$transaction(async tx => {
    const source = await candidateSources(tx, workspaceId, candidateId, true);
    if (source.set?.id !== set.id || source.extraction?.id !== extraction.id || source.evidence?.id !== evidence?.id) {
      throw new CampaignError("INTERVIEW_SOURCE_CHANGED", 409, "Requirements or candidate evidence changed. Generate a new kit.");
    }
    const record = await tx.interviewKit.create({ data: {
      workspaceId, campaignId, candidateId, documentId: extraction.documentId, setId: set.id, extractionRunId: extraction.id,
      evidenceRunId: evidence?.id, provider: origin, model: provider?.model, generated,
    } });
    await tx.auditEvent.create({ data: { workspaceId, actorId, entityId: record.id, entityType: "InterviewKit",
      action: "INTERVIEW_KIT_GENERATED", metadata: { candidateId, provider: origin } } });
    return view(record, source);
  });
}

export async function updateInterviewKit(scope: RecruiterScope, kitId: string, input: z.infer<typeof kitEditSchema>) {
  const { workspaceId, actorId } = scope;
  return db().$transaction(async tx => {
    const record = await tx.interviewKit.findFirst({ where: { id: kitId, workspaceId } });
    if (!record) throw new CampaignError("NOT_FOUND", 404, "Interview kit unavailable.");
    const source = await candidateSources(tx, workspaceId, record.candidateId, true);
    const current = view(record, source);
    if (current.stale) throw new CampaignError("STALE_INTERVIEW_KIT", 409, "Generate a current kit before editing.");
    const { requirements, sources } = current.document;
    if (new Set(input.questions.map(item => item.id)).size !== input.questions.length || input.questions.some(item => {
      const reference = sources.find(entry => entry.id === item.sourceId);
      return (item.requirementId !== null && !requirements.some(entry => entry.id === item.requirementId)) ||
        (item.sourceId !== null && (!reference || (reference.requirementId && reference.requirementId !== item.requirementId))) ||
        [item.text, item.reason, item.followUp, item.guidance, ...item.discussion].some(value => !safeInterviewText(value));
    })) throw new CampaignError("INVALID_QUESTIONS", 422, "Check question text and references. Use job-related questions and evidence from this kit.");
    const updated = await tx.interviewKit.updateMany({
      where: { id: kitId, workspaceId, updatedAt: new Date(input.updatedAt) },
      data: { edits: { ...current.document, questions: input.questions } },
    });
    if (!updated.count) throw new CampaignError("INTERVIEW_KIT_CHANGED", 409, "Another edit was saved. Reload the kit and try again.");
    await tx.auditEvent.create({ data: { workspaceId, actorId, entityId: kitId, entityType: "InterviewKit", action: "INTERVIEW_KIT_EDITED" } });
    return view(await tx.interviewKit.findUniqueOrThrow({ where: { id: kitId } }), source);
  });
}
