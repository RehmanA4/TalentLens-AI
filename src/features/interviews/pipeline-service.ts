import "server-only";
import type { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { CampaignError, lockCampaign, requireOpen } from "@/features/campaigns/data";
import { campaignEvidence } from "@/features/evidence/read-model";
import { db } from "@/lib/db/client";
import { feedbackSchema, pipelineInput, stageSchema, transitions } from "./pipeline-model";
import type { RecruiterScope } from "./service";

const byTime = [{ createdAt: "desc" }, { id: "desc" }] as const;

async function ownLockedCandidate(tx: Prisma.TransactionClient, workspaceId: string, candidateId: string, updatedAt: string) {
  const scoped = await tx.candidate.findFirst({ where: { id: candidateId, workspaceId }, select: { campaignId: true } });
  if (!scoped) throw new CampaignError("NOT_FOUND", 404, "Candidate unavailable.");
  const campaign = await lockCampaign(tx, workspaceId, scoped.campaignId);
  requireOpen(campaign.status);
  const candidate = await tx.candidate.findFirst({ where: { id: candidateId, workspaceId, campaignId: scoped.campaignId } });
  if (!candidate) throw new CampaignError("NOT_FOUND", 404, "Candidate unavailable.");
  if (candidate.updatedAt.toISOString() !== updatedAt) {
    throw new CampaignError("PIPELINE_CHANGED", 409, "The candidate changed. Refresh the pipeline before saving.");
  }
  return { candidate, campaign };
}

export async function getCampaignPipeline(workspaceId: string, campaignId: string) {
  const overview = await campaignEvidence(workspaceId, campaignId);
  const [records, events] = await Promise.all([
    db().candidate.findMany({ where: { workspaceId, campaignId }, select: {
      id: true, alias: true, stage: true, updatedAt: true, interviewAt: true, pipelineNotes: true,
      interviewFeedback: { orderBy: [...byTime], take: 8, select: { id: true, setId: true, completed: true, decision: true, content: true, createdAt: true } },
      campaign: { select: { status: true } },
    } }),
    db().auditEvent.findMany({ where: { workspaceId, entityType: "Candidate",
      entityId: { in: overview.candidates.map(item => item.id) }, action: "STAGE_CHANGED" }, orderBy: [...byTime], take: 400 }),
  ]);
  const stats = new Map(overview.candidates.map(item => [item.id, item]));
  return {
    id: overview.id, title: overview.title, requirements: overview.requirements, currentId: overview.currentId,
    candidates: records.map(record => ({
      id: record.id, alias: record.alias, stage: record.stage, updatedAt: record.updatedAt.toISOString(),
      interviewAt: record.interviewAt?.toISOString() ?? null, notes: record.pipelineNotes ?? "",
      archivedCampaign: record.campaign.status === "CLOSED", analysis: stats.get(record.id)?.status ?? "NOT_ANALYSED",
      evidence: stats.get(record.id)?.evidence ?? [], skills: stats.get(record.id)?.skills.map(item => item.title) ?? [],
      feedback: record.interviewFeedback.map(({ createdAt, ...feedback }) => ({ ...feedback, createdAt: createdAt.toISOString() })),
      history: events.filter(event => event.entityId === record.id).slice(0, 10).flatMap(event => {
        const meta = event.metadata;
        if (!meta || typeof meta !== "object" || Array.isArray(meta)) return [];
        const from = stageSchema.safeParse(meta.from), to = stageSchema.safeParse(meta.to);
        return from.success && to.success ? [{ id: event.id, from: from.data, to: to.data, date: event.createdAt.toISOString() }] : [];
      }),
    })).sort((a, b) => a.alias.localeCompare(b.alias)),
  };
}

export async function updateCandidateStage(scope: RecruiterScope, candidateId: string, input: z.infer<typeof pipelineInput>) {
  const { workspaceId, actorId } = scope;
  return db().$transaction(async tx => {
    const { candidate, campaign } = await ownLockedCandidate(tx, workspaceId, candidateId, input.updatedAt);
    const target = input.target;
    if (target && !transitions[candidate.stage].includes(target)) {
      throw new CampaignError("TRANSITION_UNAVAILABLE", 409, "This stage change is unavailable from the candidate’s current stage.");
    }
    if (target === "INTERVIEWED" || target === "DECISION_RECORDED") {
      const approval = await tx.requirementSet.findFirst({
        where: { workspaceId, campaignId: candidate.campaignId, approvedAt: { not: null } }, orderBy: { revision: "desc" },
      });
      const feedback = approval?.jdRevision === campaign.jdRevision ? await tx.interviewFeedback.findFirst({
        where: { workspaceId, campaignId: candidate.campaignId, candidateId, setId: approval.id }, orderBy: [...byTime],
      }) : null;
      if (!feedback?.completed || (target === "DECISION_RECORDED" && !feedback.decision)) {
        throw new CampaignError("INTERVIEW_FEEDBACK_REQUIRED", 409, "Save completed feedback and any required decision before changing this stage.");
      }
    }
    const updated = await tx.candidate.updateMany({
      where: { id: candidateId, workspaceId, updatedAt: candidate.updatedAt },
      data: { stage: target, pipelineNotes: input.notes || null, interviewAt: input.interviewAt ? new Date(input.interviewAt) : null },
    });
    if (!updated.count) throw new CampaignError("PIPELINE_CHANGED", 409, "The candidate changed. Refresh the pipeline before saving.");
    await tx.auditEvent.create({ data: {
      workspaceId, actorId, entityId: candidateId, entityType: "Candidate", action: target ? "STAGE_CHANGED" : "PIPELINE_UPDATED",
      ...(target && { metadata: { from: candidate.stage, to: target } }),
    } });
    return { id: candidateId, stage: target ?? candidate.stage };
  });
}

export async function recordInterviewFeedback(scope: RecruiterScope, candidateId: string, input: z.infer<typeof feedbackSchema>) {
  const { workspaceId, actorId } = scope;
  return db().$transaction(async tx => {
    const { candidate, campaign } = await ownLockedCandidate(tx, workspaceId, candidateId, input.updatedAt);
    if (!["INTERVIEW", "INTERVIEWED", "DECISION_RECORDED"].includes(candidate.stage)) {
      throw new CampaignError("INTERVIEW_NOT_PLANNED", 409, "Move the candidate to Interview planned before recording feedback.");
    }
    const approval = await tx.requirementSet.findFirst({
      where: { workspaceId, campaignId: candidate.campaignId, approvedAt: { not: null } }, orderBy: { revision: "desc" },
      select: { id: true, jdRevision: true, requirements: { select: { id: true, title: true, description: true } } },
    });
    if (approval?.id !== input.setId || approval.jdRevision !== campaign.jdRevision) {
      throw new CampaignError("APPROVAL_REQUIRED", 409, "Feedback requires the current approved requirements.");
    }
    const { observations } = input;
    if (new Set(observations.map(item => item.requirementId)).size !== observations.length ||
        observations.some(item => !approval.requirements.some(row => row.id === item.requirementId))) {
      throw new CampaignError("INVALID_OBSERVATIONS", 422, "Use approved requirements for this campaign.");
    }
    const updated = await tx.candidate.updateMany({ where: { id: candidateId, workspaceId, updatedAt: candidate.updatedAt },
      data: { updatedAt: new Date(Math.max(Date.now(), candidate.updatedAt.getTime() + 1)) } });
    if (!updated.count) throw new CampaignError("PIPELINE_CHANGED", 409, "The candidate changed. Refresh the pipeline before saving.");
    const { completed, decision, notes, rationale, skills, verification } = input;
    const record = await tx.interviewFeedback.create({ data: {
      workspaceId, campaignId: candidate.campaignId, candidateId, setId: approval.id, completed, decision,
      content: { observations, notes, rationale, skills, verification,
        requirementLabels: Object.fromEntries(approval.requirements.map(item => [item.id, item.title ?? item.description])) },
    } });
    await tx.auditEvent.create({ data: { workspaceId, actorId, entityType: "Candidate", entityId: candidateId,
      action: "INTERVIEW_FEEDBACK_RECORDED", metadata: { feedbackId: record.id, completed, decision } } });
    return { id: record.id, completed, decision, stage: candidate.stage };
  });
}
