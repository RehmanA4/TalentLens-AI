import { z } from "zod";
import { AnalysisError } from "@/lib/ai/errors";
import { channels } from "@/features/job-postings/model";

export const toolLabels = {
  get_campaign: "Read campaign",
  get_approved_requirements: "Read approved requirements",
  analyze_candidate_evidence: "Analyse candidate evidence",
  summarize_candidate_evidence: "Summarize documented evidence",
  compare_candidate_evidence: "Open candidate comparison",
  generate_interview_kit: "Generate interview kit",
  get_campaign_pipeline: "Summarize recruitment pipeline",
  generate_job_posting: "Generate job advertisement",
  recommend_platforms: "Recommend publishing platforms",
} as const;
export const toolName = z.enum(toolLabelsKeys());
function toolLabelsKeys() { return Object.keys(toolLabels) as (keyof typeof toolLabels)[]; }
export type ToolName = z.infer<typeof toolName>;
const channel = z.enum(channels);
const optionalChannel = channel.nullable();
export const planSchema = z.strictObject({
  steps: z.array(z.strictObject({ tool: toolName, channel: optionalChannel })).min(1).max(6),
});
export type Plan = z.infer<typeof planSchema>;
export const candidateIdsSchema = z.array(z.uuid()).max(5).refine(values => new Set(values).size === values.length);
export const draftInput = z.strictObject({ campaignId: z.uuid(), instruction: z.string().trim().min(8).max(1800), candidateIds: candidateIdsSchema });
export const commandInput = z.strictObject({ action: z.enum(["approve", "cancel", "advance", "retry"]), version: z.number().int().positive() });
export const resultSchema = z.strictObject({
  title: z.string(), lines: z.array(z.string()).max(20),
  links: z.array(z.strictObject({ label: z.string(), href: z.string().regex(/^\/(?!\/)/) })).max(5),
});
export type ToolResult = z.infer<typeof resultSchema>;
export const stepsSchema = z.array(z.strictObject({
  tool: toolName, channel: optionalChannel, status: z.enum(["PENDING", "RUNNING", "COMPLETED", "FAILED"]),
  startedAt: z.iso.datetime().nullable(), finishedAt: z.iso.datetime().nullable(), elapsedMs: z.number().int().nonnegative(),
  results: z.array(resultSchema).max(5), error: z.string().nullable(), retryable: z.boolean(),
})).min(1).max(6);
export type Step = z.infer<typeof stepsSchema>[number];
export const runStatus = z.enum(["AWAITING_APPROVAL", "EXECUTING", "COMPLETED", "FAILED", "CANCELLED"]);
export const examples = [
  "Analyse the resumes in this campaign and summarize documented evidence.",
  "Generate a LinkedIn job advertisement and recommend recruitment platforms.",
  "Prepare an interview kit for my selected shortlisted candidate.",
  "Summarize this campaign’s recruitment progress.",
];

export function validatePlan(plan: Plan, explicitCount: number, scopedCount: number) {
  const names = plan.steps.map(step => step.tool);
  const analysis = names.indexOf("analyze_candidate_evidence");
  const unsupported = names.some(tool => (
    (tool === "generate_interview_kit" && explicitCount !== 1) ||
    (tool === "compare_candidate_evidence" && (explicitCount < 2 || explicitCount > 3)) ||
    (["analyze_candidate_evidence", "summarize_candidate_evidence"].includes(tool) && !scopedCount)
  ));
  if (new Set(names).size !== names.length || unsupported || plan.steps.some(step => step.channel !== null && step.tool !== "generate_job_posting") ||
    (analysis >= 0 && names.some((tool, index) => index < analysis && ["summarize_candidate_evidence", "compare_candidate_evidence", "generate_interview_kit"].includes(tool)))) {
    throw new AnalysisError("INVALID_OUTPUT");
  }
  return plan;
}

export function fixturePlan(instruction: string): Plan {
  const steps: Plan["steps"] = [];
  const add = (tool: ToolName, channel: Plan["steps"][number]["channel"] = null) => steps.push({ tool, channel });
  if (/\banaly[sz]e\b|\bassess\b/i.test(instruction) && /resume|evidence|candidates?/i.test(instruction)) add("analyze_candidate_evidence");
  if (/\bcompare\b/i.test(instruction)) add("compare_candidate_evidence");
  if (/summari[sz]e|summary|evidence gaps/i.test(instruction) && /resume|evidence|qualification/i.test(instruction)) add("summarize_candidate_evidence");
  if (/\binterview (?:kit|questions|guide)\b/i.test(instruction)) add("generate_interview_kit");
  if (/\b(?:recruitment progress|pipeline|stages)\b/i.test(instruction)) add("get_campaign_pipeline");
  if (/\b(?:job (?:post\w*|ad\w*)|advertisement)\b/i.test(instruction)) {
    const platform = channels.find(item => instruction.toUpperCase().includes(item.replaceAll("_", " ")));
    add("generate_job_posting", platform ?? null);
  }
  if (/recommend/i.test(instruction) && /platform|post|publish/i.test(instruction)) add("recommend_platforms");
  if (/approved requirements/i.test(instruction) && !steps.length) add("get_approved_requirements");
  if (/\bcampaign\b/i.test(instruction) && !steps.length && /\b(?:read|show|summari[sz]e|overview)\b/i.test(instruction)) add("get_campaign");
  if (!steps.length) throw new AnalysisError("INVALID_OUTPUT");
  return { steps: steps.slice(0, 6) };
}
