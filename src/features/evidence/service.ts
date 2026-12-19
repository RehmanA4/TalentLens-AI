import "server-only";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { readEnv } from "@/lib/env";
import { allowAttempt } from "@/lib/auth/store";
import { AnalysisError } from "@/lib/ai/errors";
import { providerConfiguration } from "@/lib/ai/provider";
import { requestGrounded } from "@/lib/ai/grounded-request";
import { CampaignError, lockCampaign } from "@/features/campaigns/data";
import { requireApproved } from "@/features/resumes/intake";
import { approvedSample } from "@/features/resumes/demo";
import { fixtureEvidence } from "./demo";
import { evidencePrompt } from "./prompt";
import { citationCatalog, evidenceSchema, evidenceState, groundEvidence, localEvidence, privateOrInstruction } from "./schema";
import { protectedCriterion } from "@/features/campaigns/jd-schema";

export const matchPurpose = "REQUIREMENT_MATCH";
const evidenceVersion = "requirement-evidence-v1";
const runOrder = [{ createdAt: "desc" }, { id: "desc" }] as const;
export const batchInput = z.strictObject({
  candidateIds: z.array(z.uuid()).min(1).max(50).optional(),
});
export const reviewInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("review"), runId: z.uuid(), notes: z.string().trim().max(2000), completed: z.boolean() }),
  z.strictObject({ action: z.literal("criterion"), runId: z.uuid(), evidenceId: z.uuid(), reviewed: z.boolean(), flagged: z.boolean() }),
  z.strictObject({ action: z.literal("shortlist"), runId: z.uuid(), selected: z.boolean(), notes: z.string().trim().max(2000) }),
]);

async function candidateScope(workspaceId: string, candidateId: string) {
  const candidate = await db().candidate.findFirst({ where: { id: candidateId, workspaceId }, select: { campaignId: true } });
  if (!candidate) throw new CampaignError("NOT_FOUND", 404, "Candidate unavailable.");
  return candidate;
}

export async function analyseEvidence(workspaceId: string, actorId: string, candidateId: string, cancellation?: AbortSignal, expectedSetId?: string) {
  const { campaignId } = await candidateScope(workspaceId, candidateId);
  const env = readEnv();
  const reservation = await db().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(90263, 4)`;
    const approved = await requireApproved(tx, workspaceId, campaignId);
    if (expectedSetId && approved.id !== expectedSetId) throw new CampaignError("AGENT_SCOPE_CHANGED", 409, "The approved requirements changed. Create a new plan.");
    const latest = await tx.qualificationRun.findFirst({
      where: { candidateId, workspaceId, campaignId, setId: approved.id, purpose: matchPurpose }, orderBy: [...runOrder],
    });
    const state = evidenceState(latest ?? undefined, approved.id);
    if (state === "COMPLETED") return null;
    if (state === "ANALYSING") throw new CampaignError("ALREADY_ANALYSING", 409, "This candidate is already being analysed.");
    const active = await tx.qualificationRun.count({
      where: { purpose: matchPurpose, status: "PROCESSING", leaseUntil: { gt: new Date() } },
    });
    if (active >= env.EVIDENCE_MAX_CONCURRENT) throw new CampaignError("PROCESSING_BUSY", 429, "Evidence analysis slots are busy. Try again shortly.");
    const extraction = await tx.qualificationRun.findFirst({
      where: { workspaceId, candidateId, campaignId, purpose: "EXTRACTION", status: "COMPLETED", document: { processing: "COMPLETED" } },
      orderBy: [...runOrder],
      include: { qualifications: true, document: { include: { segments: { orderBy: { ordinal: "asc" } } } } },
    });
    if (!extraction) throw new CampaignError("EXTRACTION_REQUIRED", 409, "Process this candidate’s resume before analysing requirements.");
    const sample = approvedSample(extraction.document.checksum);
    if (!sample && !extraction.document.localSynthetic) throw new CampaignError("SYNTHETIC_ONLY", 422, "Evidence analysis currently accepts the bundled synthetic resumes.");
    const requirements = await tx.jobRequirement.findMany({ where: { setId: approved.id }, orderBy: { displayOrder: "asc" } });
    if (!requirements.length || requirements.some(({ title, description, clarification }) =>
      [title, description, clarification].some((part) => part && (protectedCriterion.test(part) || privateOrInstruction.test(part))))) {
      throw new CampaignError("UNSAFE_REQUIREMENTS", 422, "Review the approved job-related requirements before analysis.");
    }
    if (latest?.status === "PROCESSING") await tx.qualificationRun.update({
      where: { id: latest.id }, data: { status: "FAILED", errorCode: "INTERRUPTED", leaseUntil: null, completedAt: new Date() },
    });
    const provider = extraction.document.localSynthetic ? null : providerConfiguration(env);
    const run = await tx.qualificationRun.create({ data: {
      workspaceId, campaignId, candidateId, documentId: extraction.documentId, setId: approved.id, purpose: matchPurpose,
      origin: provider?.kind ?? "local_synthetic", model: provider?.model, extractionVersion: evidenceVersion, status: "PROCESSING",
      leaseUntil: new Date(Date.now() + env.AI_REQUEST_TIMEOUT_MS + 15_000),
    } });
    return { run, requirements, extraction, sample, provider };
  });
  if (!reservation) return;
  const { run, requirements, extraction, sample, provider } = reservation;
  try {
    if (!(await allowAttempt("requirement-evidence", workspaceId, 10 * 60_000, 55))
      || (provider && provider.kind !== "fixture" && !(await allowAttempt("requirement-evidence-live", "global", 60 * 60_000, 60)))) {
      throw new CampaignError("RATE_LIMIT", 429, "Evidence analysis limit reached. Try again later.");
    }
    const catalog = citationCatalog(extraction.document.segments, extraction.qualifications);
    const evidence = provider ? await requestGrounded(provider, {
      system: evidencePrompt, schema: evidenceSchema, user: JSON.stringify({
        requirements: requirements.map(({ id, title, description, clarification }) => ({ id, title, description, clarification })),
        catalog: catalog.map(({ id, source, page, paragraph, quote }) => ({ id, source, page, paragraph, quote })),
      }), fixture: () => fixtureEvidence(sample!.id, requirements, catalog),
    }, (output) => groundEvidence(output, requirements, catalog), cancellation)
      : groundEvidence(evidenceSchema.parse(localEvidence(requirements, catalog)), requirements, catalog);
    await db().$transaction(async (tx) => {
      const approved = await requireApproved(tx, workspaceId, campaignId);
      if (approved.id !== run.setId) throw new CampaignError("APPROVAL_CHANGED", 409, "The campaign’s approved requirements changed. Run analysis again.");
      const published = await tx.qualificationRun.updateMany({
        where: { id: run.id, workspaceId, status: "PROCESSING", leaseUntil: { gt: new Date() } },
        data: { status: "COMPLETED", leaseUntil: null, completedAt: new Date() },
      });
      if (!published.count) throw new CampaignError("INTERRUPTED", 409, "The attempt expired. Start analysis again.");
      for (const { excerpts, ...row } of evidence) {
        await tx.requirementEvidence.create({ data: {
          ...row, runId: run.id, setId: run.setId, documentId: run.documentId,
          excerpts: { create: excerpts },
        } });
      }
      await tx.auditEvent.create({ data: { workspaceId, actorId, entityType: "Candidate", entityId: candidateId,
        action: "EVIDENCE_COMPLETED", metadata: { provider: run.origin, setId: run.setId } } });
    });
  } catch (cause) {
    const code = cause instanceof AnalysisError || cause instanceof CampaignError ? cause.code : "EVIDENCE_FAILED";
    await db().$transaction(async (tx) => {
      const failed = await tx.qualificationRun.updateMany({
        where: { id: run.id, workspaceId, status: "PROCESSING" },
        data: { status: "FAILED", leaseUntil: null, completedAt: new Date(), errorCode: code },
      });
      if (failed.count) await tx.auditEvent.create({ data: { workspaceId, actorId, entityType: "Candidate", entityId: candidateId,
        action: "EVIDENCE_FAILED", metadata: { code } } });
    });
    throw cause;
  }
}

export async function prepareEvidenceBatch(workspaceId: string, campaignId: string, ids?: string[]) {
  return db().$transaction(async (tx) => {
    const snapshot = await requireApproved(tx, workspaceId, campaignId);
    if (ids && await tx.candidate.count({ where: { workspaceId, campaignId, id: { in: ids } } }) !== new Set(ids).size) {
      throw new CampaignError("NOT_FOUND", 404, "One or more candidates are unavailable.");
    }
    const candidates = await tx.candidate.findMany({
      where: { workspaceId, campaignId, id: ids ? { in: ids } : undefined,
        resumes: { some: { processing: "COMPLETED" } },
        runs: { none: { setId: snapshot.id, purpose: matchPurpose, OR: [
          { status: "COMPLETED" }, { status: "PROCESSING", leaseUntil: { gt: new Date() } },
        ] } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true }, take: 50,
    });
    return { candidateIds: candidates.map(({ id }) => id), concurrency: readEnv().EVIDENCE_MAX_CONCURRENT };
  });
}

export async function changeCandidateReview(workspaceId: string, actorId: string, candidateId: string, input: z.infer<typeof reviewInput>) {
  const { campaignId } = await candidateScope(workspaceId, candidateId);
  await db().$transaction(async (tx) => {
    await lockCampaign(tx, workspaceId, campaignId);
    const candidate = await tx.candidate.findFirst({ where: { id: candidateId, workspaceId, campaignId } });
    if (!candidate) throw new CampaignError("NOT_FOUND", 404, "Candidate unavailable.");
    const undo = input.action === "shortlist" && !input.selected;
    if (undo) {
      if (candidate.stage !== "SHORTLISTED") throw new CampaignError("STAGE_CHANGED", 409, "This candidate is no longer shortlisted.");
      if (!(await tx.qualificationRun.findFirst({ where: { id: input.runId, workspaceId, campaignId, candidateId, purpose: matchPurpose } }))) {
        throw new CampaignError("NOT_FOUND", 404, "Evidence unavailable.");
      }
    } else {
      const snapshot = await requireApproved(tx, workspaceId, campaignId);
      const run = await tx.qualificationRun.findFirst({
        where: { workspaceId, candidateId, campaignId, setId: snapshot.id, purpose: matchPurpose, status: "COMPLETED" }, orderBy: [...runOrder],
      });
      if (run?.id !== input.runId) throw new CampaignError("EVIDENCE_CHANGED", 409, "Open the current evidence before changing this review.");
    }
    if (input.action === "criterion") {
      const changed = await tx.requirementEvidence.updateMany({
        where: { id: input.evidenceId, runId: input.runId },
        data: { flagged: input.flagged, reviewedAt: input.reviewed ? new Date() : null },
      });
      if (!changed.count) throw new CampaignError("NOT_FOUND", 404, "Requirement evidence unavailable.");
    } else if (input.action === "review") {
      const run = await tx.qualificationRun.findUniqueOrThrow({ where: { id: input.runId } });
      await tx.candidate.update({ where: { id: candidateId }, data: {
        reviewNotes: input.notes || null, review: input.completed ? "REVIEWED" : "PENDING", reviewedSetId: run.setId,
      } });
    } else {
      if (input.selected && !["UPLOADED", "UNDER_REVIEW"].includes(candidate.stage)) throw new CampaignError("STAGE_CHANGED", 409, "The candidate’s stage has changed.");
      await tx.candidate.update({ where: { id: candidateId }, data: {
        stage: input.selected ? "SHORTLISTED" : "UNDER_REVIEW", decisionNotes: input.notes || null,
      } });
    }
    await tx.auditEvent.create({ data: { workspaceId, actorId, entityType: "Candidate", entityId: candidateId,
      action: input.action === "shortlist" ? "STAGE_CHANGED" : "CANDIDATE_REVIEW_UPDATED",
      metadata: input.action === "shortlist" ? { from: candidate.stage, to: input.selected ? "SHORTLISTED" : "UNDER_REVIEW" } : { operation: input.action },
    } });
  });
}
