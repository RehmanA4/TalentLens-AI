import "server-only";
import { CampaignError, ownCampaign } from "@/features/campaigns/data";
import { analyseEvidence } from "@/features/evidence/service";
import { candidateEvidence } from "@/features/evidence/read-model";
import { analysisLabels, evidenceLabels } from "@/features/evidence/schema";
import { getCandidate } from "@/features/resumes/read-model";
import { generateInterviewKit, type RecruiterScope } from "@/features/interviews/service";
import { defaultConfig } from "@/features/interviews/model";
import { getCampaignPipeline } from "@/features/interviews/pipeline-service";
import { stageLabels } from "@/features/interviews/pipeline-model";
import { generatePosting } from "@/features/job-postings/service";
import { defaults } from "@/features/job-postings/model";
import { platformInfo, recommendPlatforms } from "@/features/job-postings/platforms";
import { db } from "@/lib/db/client";
import { candidateIdsSchema, type Step, type ToolName, type ToolResult } from "./model";

export async function campaignContext(workspaceId: string, id: string) {
  const campaign = await ownCampaign(workspaceId, id);
  if (!campaign) throw new CampaignError("NOT_FOUND", 404, "Campaign unavailable.");
  const latest = campaign.requirementSets[0];
  const approved = campaign.status === "ACTIVE" && latest?.jdRevision === campaign.jdRevision ? latest : null;
  return { campaign, approved };
}
type Context = Awaited<ReturnType<typeof campaignContext>> & {
  scope: RecruiterScope; candidateIds: string[]; step: Step; signal: AbortSignal;
};
const campaignUrl = (ctx: Context) => `/campaigns/${ctx.campaign.id}`;
const matrix = (ctx: Context) => ({ label: "Open evidence matrix", href: campaignUrl(ctx) + "/evidence" });
const candidateLink = (id: string, label: string) => ({ label, href: `/candidates/${id}?blind=1` });
const requireSet = (ctx: Context) => {
  if (!ctx.approved) throw new CampaignError("APPROVAL_REQUIRED", 409, "Approve the current campaign requirements before running this tool.");
  return ctx.approved;
};
const evidenceTool = async (ctx: Context, id: string) => {
  const evidence = await candidateEvidence(ctx.scope.workspaceId, id);
  if (evidence.campaignId !== ctx.campaign.id) throw new CampaignError("NOT_FOUND", 404, "Candidate unavailable in this campaign.");
  if (evidence.currentId !== ctx.approved?.id) throw new CampaignError("AGENT_SCOPE_CHANGED", 409, "The approved requirements changed. Create a new plan.");
  return evidence;
};

const registry: Record<ToolName, (ctx: Context) => Promise<ToolResult>> = {
  get_campaign: async ctx => ({
    title: ctx.campaign.title, lines: [`${ctx.campaign.company} · ${ctx.campaign.location}`, `Job description revision ${ctx.campaign.jdRevision}`],
    links: [{ label: "Open campaign", href: campaignUrl(ctx) }],
  }),
  get_approved_requirements: async ctx => ({
    title: "Approved requirements", lines: requireSet(ctx).requirements.map(item => `${item.priority === "REQUIRED" ? "Required" : "Preferred"} · ${item.description}`),
    links: [{ label: "Open approved requirements", href: campaignUrl(ctx) }],
  }),
  analyze_candidate_evidence: async ctx => {
    const set = requireSet(ctx);
    const id = ctx.candidateIds[ctx.step.results.length];
    if (!id) throw new CampaignError("CANDIDATES_REQUIRED", 409, "Choose a processed candidate in this campaign and create a new plan.");
    const before = await evidenceTool(ctx, id);
    if (before.status !== "COMPLETED") await analyseEvidence(ctx.scope.workspaceId, ctx.scope.actorId, id, ctx.signal, set.id);
    const after = await evidenceTool(ctx, id);
    if (after.status !== "COMPLETED") throw new CampaignError("EVIDENCE_UNAVAILABLE", 409, "Current evidence is unavailable. Review the candidate’s resume processing status.");
    return { title: after.alias, lines: [before.status === "COMPLETED" ? "Reused current evidence analysis." : "Completed and saved evidence analysis.",
      `${after.analysis?.rows.length ?? 0} approved requirements assessed.`], links: [candidateLink(id, "Inspect candidate evidence")] };
  },
  summarize_candidate_evidence: async ctx => {
    requireSet(ctx);
    const candidates = await Promise.all(ctx.candidateIds.map(async id => {
      const evidence = await evidenceTool(ctx, id);
      const profile = await getCandidate(ctx.scope.workspaceId, id, true);
      const rows = evidence.status === "COMPLETED" ? evidence.analysis?.rows ?? [] : [];
      const skills = [...new Set(profile.qualifications.filter(item => item.category === "SKILL").map(item => item.title ?? item.description))].slice(0, 4);
      const gaps = rows.filter(item => item.status !== "SUPPORTED").map(item => `${item.requirement.title ?? item.requirement.description} (${evidenceLabels[item.status]})`);
      return [
        `${evidence.alias} · ${analysisLabels[evidence.status]}${rows.length ? ` · ${rows.filter(row => row.status === "SUPPORTED").length} supported of ${rows.length} requirements` : ""}`,
        `Documented skills: ${skills.join(", ") || "none in the current extraction"}.`,
        gaps.length ? `Evidence gaps: ${gaps.join("; ")}.` : "",
      ].filter(Boolean);
    }));
    return { title: "Documented qualifications and evidence gaps", lines: candidates.flat(), links: [matrix(ctx)] };
  },
  compare_candidate_evidence: async ctx => {
    requireSet(ctx);
    const candidates = await Promise.all(ctx.candidateIds.map(id => evidenceTool(ctx, id)));
    const query = new URLSearchParams(ctx.candidateIds.map(id => ["candidate", id]));
    return { title: "Candidate evidence comparison", lines: candidates.map(item => `${item.alias} · ${analysisLabels[item.status]}`),
      links: [{ label: "Open candidate comparison", href: campaignUrl(ctx) + "/evidence/compare?" + query }] };
  },
  generate_interview_kit: async ctx => {
    const set = requireSet(ctx);
    const id = ctx.candidateIds[0];
    const candidate = await evidenceTool(ctx, id);
    const kit = await generateInterviewKit(ctx.scope, id, defaultConfig, ctx.signal, set.id);
    return { title: "Interview kit saved", lines: [`${candidate.alias} · ${kit.document.questions.length} grounded questions`],
      links: [{ label: "Open interview kit", href: `/interviews?campaignId=${ctx.campaign.id}&candidateId=${id}&kitId=${kit.id}` }] };
  },
  get_campaign_pipeline: async ctx => {
    const pipeline = await getCampaignPipeline(ctx.scope.workspaceId, ctx.campaign.id);
    const counts = new Map<string, number>();
    for (const candidate of pipeline.candidates) counts.set(stageLabels[candidate.stage], (counts.get(stageLabels[candidate.stage]) ?? 0) + 1);
    return { title: "Recruitment progress", lines: counts.size ? Array.from(counts, ([stage, count]) => `${stage} · ${count}`) : ["No candidates in this campaign yet."],
      links: [{ label: "Open recruitment pipeline", href: `/pipeline?campaignId=${ctx.campaign.id}` }] };
  },
  generate_job_posting: async ctx => {
    const set = requireSet(ctx);
    const draft = await generatePosting(ctx.scope.workspaceId, ctx.scope.actorId, ctx.campaign.id, defaults, ctx.signal, set.id);
    const channel = ctx.step.channel ?? "GENERAL_JOB_BOARD";
    return { title: `${platformInfo[channel].name} draft saved`, lines: draft.missing.length ? [`Review before publishing: ${draft.missing.join(", ")}.`] : ["Draft ready for recruiter review."],
      links: [{ label: "Open job advertisement", href: `/job-postings?campaignId=${ctx.campaign.id}&postingId=${draft.id}&channel=${channel}` }] };
  },
  recommend_platforms: async ctx => ({
    title: "Curated publishing recommendations",
    lines: recommendPlatforms(ctx.campaign, defaults).map(item => `${platformInfo[item.platform].name} · ${item.reason}`),
    links: [{ label: "Open Job Posting Studio", href: `/job-postings?campaignId=${ctx.campaign.id}` }],
  }),
};

export async function runTool(scope: RecruiterScope, campaignId: string, jdRevision: number, setId: string | null,
  candidateIds: string[], step: Step, signal: AbortSignal) {
  candidateIdsSchema.parse(candidateIds);
  const context = await campaignContext(scope.workspaceId, campaignId);
  if (context.campaign.jdRevision !== jdRevision || (context.approved?.id ?? null) !== setId) {
    throw new CampaignError("AGENT_SCOPE_CHANGED", 409, "The campaign requirements changed. Create a new plan to use the current revision.");
  }
  if (candidateIds.length && await db().candidate.count({ where: { workspaceId: scope.workspaceId, campaignId, id: { in: candidateIds } } }) !== candidateIds.length) {
    throw new CampaignError("NOT_FOUND", 404, "The candidate scope changed. Create a new plan.");
  }
  return registry[step.tool]({ ...context, candidateIds, step, scope, signal });
}
