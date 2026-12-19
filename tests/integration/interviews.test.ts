import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, expect, it, vi } from "vitest";
import { createOwner } from "@/lib/auth/store";
import { db } from "@/lib/db/client";
import { createCampaign } from "@/features/campaigns/data";
import { acceptResume, processResume } from "@/features/resumes/intake";
import { defaultConfig } from "@/features/interviews/model";
import { generateInterviewKit, getInterviewKit, listInterviewKits, updateInterviewKit } from "@/features/interviews/service";
import { getCampaignPipeline, recordInterviewFeedback, updateCandidateStage } from "@/features/interviews/pipeline-service";
import * as provider from "@/lib/ai/provider";
import { AnalysisError } from "@/lib/ai/errors";

vi.mock("server-only", () => ({}));
const owners: Awaited<ReturnType<typeof createOwner>>[] = [];
afterAll(async () => {
  await db().workspace.deleteMany({ where: { id: { in: owners.map(owner => owner.workspaceId) } } });
  await db().user.deleteMany({ where: { id: { in: owners.map(owner => owner.userId) } } });
  await db().$disconnect();
});

it("recovers failed kits, scopes edits, logs human pipeline stages and stores separate feedback", async () => {
  vi.stubEnv("APP_DATA_MODE", "synthetic_rehearsal");
  vi.stubEnv("AI_PROVIDER", "fixture");
  try {
    const owner = await createOwner({ name: "Interview recruiter", workspace: "Interview test" });
    const other = await createOwner({ name: "Other recruiter", workspace: "Other interview test" });
    owners.push(owner, other);
    const { workspaceId, userId } = owner;
    const scope = { workspaceId, actorId: userId };
    const outsider = { workspaceId: other.workspaceId, actorId: other.userId };
    const campaign = await createCampaign(workspaceId, userId, { title: "Platform Engineer", company: "Harborlight",
      department: "Engineering", location: "Remote", employmentType: "FULL_TIME", jobDescription: "Build TypeScript HTTP APIs and test integrations." });
    await db().hiringCampaign.update({ where: { id: campaign.id }, data: { status: "ACTIVE" } });
    const set = await db().requirementSet.create({ data: {
      workspaceId, campaignId: campaign.id, revision: 1, jdRevision: 1, approvedAt: new Date(),
      requirements: { create: { description: "Build TypeScript HTTP APIs.", priority: "REQUIRED", category: "TECHNICAL", displayOrder: 0 } },
    }, include: { requirements: true } });
    const resume = await acceptResume(workspaceId, userId, campaign.id, randomUUID(), "sample-01.pdf", "application/pdf",
      readFileSync(new URL("../../fixtures/resumes/sample-01.pdf", import.meta.url)));
    await processResume(workspaceId, userId, resume.id);
    const candidateId = (await db().resumeDocument.findUniqueOrThrow({ where: { id: resume.id } })).candidateId;
    await expect(generateInterviewKit(outsider, candidateId, defaultConfig)).rejects.toMatchObject({ status: 404 });
    const failure = vi.spyOn(provider, "requestStructured").mockRejectedValueOnce(new AnalysisError("PROVIDER_UNAVAILABLE"));
    await expect(generateInterviewKit(scope, candidateId, defaultConfig)).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    expect((await listInterviewKits(workspaceId, candidateId)).kits).toHaveLength(0);
    failure.mockRestore();
    const first = await generateInterviewKit(scope, candidateId, defaultConfig);
    expect(first).toMatchObject({ provider: "fixture", stale: false });
    expect(first.document.questions).toHaveLength(8);
    const edited = { updatedAt: first.updatedAt,
      questions: first.document.questions.map((question, index) => index === 0 ? { ...question, text: "Describe the scoping of your API work." } : question) };
    await expect(getInterviewKit(other.workspaceId, first.id)).rejects.toMatchObject({ status: 404 });
    await expect(updateInterviewKit(outsider, first.id, edited)).rejects.toMatchObject({ status: 404 });
    const saved = await updateInterviewKit(scope, first.id, edited);
    expect(saved.document.questions[0].text).toBe("Describe the scoping of your API work.");
    expect(saved.original.questions[0].text).toBe(first.document.questions[0].text);
    const fresh = await generateInterviewKit(scope, candidateId, { focus: "TECHNICAL", duration: 60 });
    expect(fresh.id).not.toBe(first.id);
    const state = () => db().candidate.findUniqueOrThrow({ where: { id: candidateId } });
    const move = async (target: "UNDER_REVIEW" | "SHORTLISTED" | "INTERVIEW" | "INTERVIEWED" | "DECISION_RECORDED") =>
      updateCandidateStage(scope, candidateId, { updatedAt: (await state()).updatedAt.toISOString(), target, notes: "Verify API ownership.", interviewAt: null });
    await expect(move("INTERVIEW")).rejects.toMatchObject({ code: "TRANSITION_UNAVAILABLE" });
    await expect(updateCandidateStage(outsider, candidateId, { updatedAt: (await state()).updatedAt.toISOString(), notes: "", interviewAt: null })).rejects.toMatchObject({ status: 404 });
    await move("UNDER_REVIEW"); await move("SHORTLISTED"); await move("INTERVIEW");
    await expect(move("INTERVIEWED")).rejects.toMatchObject({ code: "INTERVIEW_FEEDBACK_REQUIRED" });
    await recordInterviewFeedback(scope, candidateId, {
      updatedAt: (await state()).updatedAt.toISOString(), setId: set.id, completed: true, decision: "HOLD", rationale: "Verify project scope.",
      notes: "Explained an API design.", skills: "TypeScript", verification: "Project scope", observations: [{ requirementId: set.requirements[0].id, text: "Explained PostgreSQL transactions." }],
    });
    expect((await state()).stage).toBe("INTERVIEW");
    await move("INTERVIEWED"); await move("DECISION_RECORDED");
    expect((await getCampaignPipeline(workspaceId, campaign.id)).candidates[0]).toMatchObject({
      stage: "DECISION_RECORDED", feedback: [{ completed: true, decision: "HOLD", content: { skills: "TypeScript" } }],
    });
    expect(await db().auditEvent.count({ where: { workspaceId, entityId: candidateId, action: "STAGE_CHANGED" } })).toBe(5);
    const extraction = await db().qualificationRun.findFirstOrThrow({ where: { candidateId, purpose: "EXTRACTION" } });
    await db().qualificationRun.create({ data: {
      workspaceId, campaignId: campaign.id, candidateId, documentId: extraction.documentId, setId: set.id,
      purpose: "REQUIREMENT_MATCH", status: "COMPLETED",
    } });
    expect((await getInterviewKit(workspaceId, fresh.id)).stale).toBe(true);
    await expect(updateInterviewKit(scope, fresh.id, { updatedAt: fresh.updatedAt, questions: fresh.document.questions }))
      .rejects.toMatchObject({ code: "STALE_INTERVIEW_KIT" });
    await db().hiringCampaign.update({ where: { id: campaign.id }, data: { jdRevision: 2 } });
    expect((await listInterviewKits(workspaceId, candidateId)).kits).toHaveLength(2);
    await expect(generateInterviewKit(scope, candidateId, defaultConfig)).rejects.toMatchObject({ code: "INTERVIEW_SOURCE_REQUIRED" });
  } finally { vi.restoreAllMocks(); vi.unstubAllEnvs(); }
}, 40_000);
