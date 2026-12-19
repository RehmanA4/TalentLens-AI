import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createOwner } from "@/lib/auth/store";
import { db } from "@/lib/db/client";
import { createCampaign } from "@/features/campaigns/data";
import { sampleJd } from "@/features/campaigns/jd-sample";
import { demoAnalysis } from "@/lib/ai/demo";
import { AnalysisError } from "@/lib/ai/errors";
import * as provider from "@/lib/ai/provider";
import { acceptResume, processResume } from "@/features/resumes/intake";
import { mime } from "@/features/resumes/files";
import { analyseEvidence, changeCandidateReview, prepareEvidenceBatch } from "@/features/evidence/service";
import { candidateEvidence, campaignEvidence } from "@/features/evidence/read-model";

const owners: Awaited<ReturnType<typeof createOwner>>[] = [];
afterAll(async () => {
  await db().workspace.deleteMany({ where: { id: { in: owners.map((owner) => owner.workspaceId) } } });
  await db().user.deleteMany({ where: { id: { in: owners.map((owner) => owner.userId) } } });
  await db().$disconnect();
});

it("analyses a batch, recovers a failed attempt, records recruiter decisions and preserves stale results", async () => {
  vi.stubEnv("APP_DATA_MODE", "synthetic_rehearsal");
  vi.stubEnv("AI_PROVIDER", "fixture");
  const owner = await createOwner({ name: "Evidence owner", workspace: "Evidence test" });
  const other = await createOwner({ name: "Other owner", workspace: "Other evidence test" });
  owners.push(owner, other);
  const { workspaceId, userId } = owner;
  const campaign = await createCampaign(workspaceId, userId, {
    title: "Platform engineer", company: "Harborlight", department: "Engineering", location: "Remote",
    employmentType: "FULL_TIME", jobDescription: sampleJd,
  });
  const approve = (revision: number) => db().requirementSet.create({ data: {
    workspaceId, campaignId: campaign.id, revision, jdRevision: revision, approvedAt: new Date(), approvedById: userId,
    requirements: { create: demoAnalysis(sampleJd).requirements.map(({ title, description, priority, category, clarification }, displayOrder) =>
      ({ title, description, priority, category, clarification, displayOrder, reviewedAt: new Date() })) },
  } });
  const batch = randomUUID();
  const upload = (name: string, media: string) => acceptResume(workspaceId, userId, campaign.id, batch, name, media,
    readFileSync(new URL(`../../fixtures/resumes/${name}`, import.meta.url)));
  try {
    await expect(prepareEvidenceBatch(workspaceId, campaign.id)).rejects.toMatchObject({ code: "APPROVAL_REQUIRED" });
    const snapshot = await approve(1);
    await db().hiringCampaign.update({ where: { id: campaign.id }, data: { status: "ACTIVE" } });
    const [pdf, docx] = await Promise.all([upload("sample-01.pdf", mime.pdf), upload("sample-02.docx", mime.docx)]);
    await processResume(workspaceId, userId, pdf.id);
    await processResume(workspaceId, userId, docx.id);
    const queue = await prepareEvidenceBatch(workspaceId, campaign.id);
    expect(queue.candidateIds).toHaveLength(2);
    const first = (await db().resumeDocument.findUniqueOrThrow({ where: { id: pdf.id } })).candidateId;
    const second = (await db().resumeDocument.findUniqueOrThrow({ where: { id: docx.id } })).candidateId;
    await expect(candidateEvidence(other.workspaceId, first)).rejects.toMatchObject({ status: 404 });
    await expect(analyseEvidence(other.workspaceId, other.userId, first)).rejects.toMatchObject({ status: 404 });
    await expect(prepareEvidenceBatch(other.workspaceId, campaign.id)).rejects.toMatchObject({ status: 404 });

    let started!: () => void;
    let reject!: (error: AnalysisError) => void;
    const signal = new Promise<void>((resolve) => { started = resolve; });
    const mock = vi.spyOn(provider, "requestStructured").mockImplementationOnce(() => {
      started();
      return new Promise((_, fail) => { reject = fail; });
    });
    const attempt = analyseEvidence(workspaceId, userId, first);
    const failure = expect(attempt).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    await signal;
    try {
      await expect(analyseEvidence(workspaceId, userId, first)).rejects.toMatchObject({ code: "ALREADY_ANALYSING" });
    } finally { reject(new AnalysisError("PROVIDER_UNAVAILABLE")); }
    await failure;
    expect((await candidateEvidence(workspaceId, first)).status).toBe("FAILED");
    mock.mockRestore();
    await Promise.all([analyseEvidence(workspaceId, userId, first), analyseEvidence(workspaceId, userId, second)]);
    const evidence = await candidateEvidence(workspaceId, first);
    expect(evidence).toMatchObject({ status: "COMPLETED", stage: "UPLOADED", review: "PENDING", analysis: { provider: "fixture", setId: snapshot.id } });
    const run = evidence.analysis!;
    expect(run.rows).toHaveLength(5);
    expect(new Set(run.rows.map(({ status }) => status))).toEqual(new Set(["SUPPORTED", "PARTIALLY_SUPPORTED", "NOT_DOCUMENTED", "REQUIRES_VERIFICATION"]));
    for (const item of run.rows.flatMap(({ excerpts }) => excerpts)) {
      const source = await db().resumeSegment.findUniqueOrThrow({ where: { documentId_ordinal: { documentId: pdf.id, ordinal: item.segment.ordinal } } });
      expect(source.text).toContain(item.quote);
      expect(item.segment.page).toBe(source.page);
    }
    expect((await prepareEvidenceBatch(workspaceId, campaign.id)).candidateIds).toEqual([]);
    await changeCandidateReview(workspaceId, userId, first, { action: "criterion", runId: run.id, evidenceId: run.rows[0].id, reviewed: true, flagged: true });
    await changeCandidateReview(workspaceId, userId, first, { action: "review", runId: run.id, completed: true, notes: "Confirm documented work." });
    await changeCandidateReview(workspaceId, userId, first, { action: "shortlist", runId: run.id, selected: true, notes: "Discuss API ownership." });
    expect(await candidateEvidence(workspaceId, first)).toMatchObject({ reviewedCurrent: true, reviewNotes: "Confirm documented work.", stage: "SHORTLISTED" });
    expect((await campaignEvidence(workspaceId, campaign.id)).counts.Shortlisted).toBe(1);

    await db().hiringCampaign.update({ where: { id: campaign.id }, data: { jdRevision: 2 } });
    expect((await candidateEvidence(workspaceId, first)).status).toBe("STALE");
    await expect(analyseEvidence(workspaceId, userId, first)).rejects.toMatchObject({ code: "APPROVAL_REQUIRED" });
    await changeCandidateReview(workspaceId, userId, first, { action: "shortlist", runId: run.id, selected: false, notes: "" });
    expect((await candidateEvidence(workspaceId, first)).stage).toBe("UNDER_REVIEW");
    const secondSnapshot = await approve(2);
    await analyseEvidence(workspaceId, userId, first);
    expect(await candidateEvidence(workspaceId, first)).toMatchObject({ status: "COMPLETED", reviewedCurrent: false, analysis: { setId: secondSnapshot.id } });
    expect(await db().requirementEvidence.count({ where: { runId: run.id, reviewedAt: { not: null }, flagged: true } })).toBe(1);
    expect(await db().auditEvent.count({ where: { workspaceId, entityId: first, action: "STAGE_CHANGED" } })).toBe(2);
    expect(await db().auditEvent.count({ where: { workspaceId, entityId: first, action: "EVIDENCE_FAILED" } })).toBe(1);
  } finally { vi.restoreAllMocks(); vi.unstubAllEnvs(); }
}, 45_000);
