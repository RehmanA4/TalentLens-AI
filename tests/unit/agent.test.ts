import { expect, it } from "vitest";
import { draftInput, fixturePlan, planSchema, validatePlan } from "@/features/agent/model";

it("accepts a multi-tool plan with a known posting variant", () => {
  const plan = fixturePlan("Analyse the resumes and summarize the evidence, then generate a LinkedIn job advertisement.");
  expect(validatePlan(planSchema.parse(plan), 0, 3).steps.map(step => step.tool))
    .toEqual(["analyze_candidate_evidence", "summarize_candidate_evidence", "generate_job_posting"]);
  expect(plan.steps[2].channel).toBe("LINKEDIN");
});

it("rejects prohibited tools, arbitrary arguments, and oversized plans or candidate sets", () => {
  for (const tool of ["hire_candidate", "shortlist_candidate", "reject_candidate", "rank_candidates", "publish_posting", "exec"]) {
    expect(planSchema.safeParse({ steps: [{ tool, channel: null }] }).success).toBe(false);
  }
  const step = { tool: "get_campaign", channel: null };
  expect(planSchema.safeParse({ steps: [{ ...step, candidateId: crypto.randomUUID() }] }).success).toBe(false);
  expect(planSchema.safeParse({ steps: Array(7).fill(step) }).success).toBe(false);
  expect(draftInput.safeParse({
    campaignId: crypto.randomUUID(), instruction: "Summarize my campaign", candidateIds: Array.from({ length: 6 }, () => crypto.randomUUID()),
  }).success).toBe(false);
});

it("requires explicit interview and comparison selections and orders evidence dependencies", () => {
  expect(() => validatePlan(fixturePlan("Prepare an interview kit"), 0, 1)).toThrow();
  expect(() => validatePlan(fixturePlan("Compare candidates"), 4, 4)).toThrow();
  expect(() => validatePlan({ steps: [
    { tool: "summarize_candidate_evidence", channel: null }, { tool: "analyze_candidate_evidence", channel: null },
  ] }, 0, 5)).toThrow();
  expect(() => fixturePlan("Automatically hire the strongest applicant")).toThrow();
});
