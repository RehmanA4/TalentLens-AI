import { z } from "zod";

export const stages = ["UPLOADED", "UNDER_REVIEW", "SHORTLISTED", "INTERVIEW", "INTERVIEWED",
  "DECISION_RECORDED", "ARCHIVED", "HIRED", "NOT_PROCEEDING"] as const;
export const stageSchema = z.enum(stages);
export type Stage = z.infer<typeof stageSchema>;
export const stageLabels: Record<Stage, string> = {
  UPLOADED: "Awaiting review", UNDER_REVIEW: "Under review", SHORTLISTED: "Shortlisted", INTERVIEW: "Interview planned",
  INTERVIEWED: "Interviewed", DECISION_RECORDED: "Decision recorded", ARCHIVED: "Archived", HIRED: "Hired", NOT_PROCEEDING: "Not proceeding",
};
export const transitions: Record<Stage, readonly Stage[]> = {
  UPLOADED: ["UNDER_REVIEW", "ARCHIVED"], UNDER_REVIEW: ["SHORTLISTED", "ARCHIVED"],
  SHORTLISTED: ["INTERVIEW", "UNDER_REVIEW", "ARCHIVED"], INTERVIEW: ["INTERVIEWED", "SHORTLISTED", "ARCHIVED"],
  INTERVIEWED: ["DECISION_RECORDED", "INTERVIEW", "ARCHIVED"], DECISION_RECORDED: ["INTERVIEWED", "ARCHIVED"],
  HIRED: ["ARCHIVED"], NOT_PROCEEDING: ["ARCHIVED"], ARCHIVED: ["UNDER_REVIEW"],
};
export const pipelineInput = z.strictObject({
  updatedAt: z.iso.datetime(), target: stageSchema.optional(), notes: z.string().trim().max(2500),
  interviewAt: z.iso.datetime().nullable(),
});
export const decisionLabels = {
  ADVANCE: "Advance", HOLD: "Hold for review", OFFER: "Recommend an offer", DO_NOT_PROCEED: "Do not proceed",
} as const;
const text = (max: number) => z.string().trim().max(max);
export const feedbackSchema = z.strictObject({
  updatedAt: z.iso.datetime(), setId: z.uuid(), completed: z.boolean(),
  observations: z.array(z.strictObject({ requirementId: z.uuid(), text: text(1000).min(1) })).max(12),
  skills: text(2000), verification: text(2000), notes: text(3000),
  decision: z.enum(["ADVANCE", "HOLD", "OFFER", "DO_NOT_PROCEED"]).nullable(), rationale: text(2000),
}).refine(input => !input.decision || (input.completed && Boolean(input.rationale)),
  { message: "Complete the interview and enter a rationale before recording a decision." });
export type FeedbackInput = z.infer<typeof feedbackSchema>;
