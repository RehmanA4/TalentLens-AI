import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createOwner } from "@/lib/auth/store";
import { db } from "@/lib/db/client";
import { createCampaign } from "@/features/campaigns/data";
import { acceptResume, processResume } from "@/features/resumes/intake";
import { deleteRecord, getCandidate, getResume } from "@/features/resumes/read-model";
import { mime } from "@/features/resumes/files";
import { AnalysisError } from "@/lib/ai/errors";
import * as provider from "@/lib/ai/provider";

const owners: Awaited<ReturnType<typeof createOwner>>[] = [];
const file = (name: string) => readFileSync(new URL(`../../fixtures/resumes/${name}`, import.meta.url));

afterAll(async () => {
  await db().workspace.deleteMany({ where: { id: { in: owners.map((owner) => owner.workspaceId) } } });
  await db().user.deleteMany({ where: { id: { in: owners.map((owner) => owner.userId) } } });
  await db().$disconnect();
});

it("scopes actual PDF and DOCX uploads, retries a failed provider run, retains citations and deletes dependent data", async () => {
  vi.stubEnv("APP_DATA_MODE", "synthetic_rehearsal");
  vi.stubEnv("AI_PROVIDER", "fixture");
  const owner = await createOwner({ name: "Intake test", workspace: "Intake test" });
  const other = await createOwner({ name: "Other test", workspace: "Other test" });
  owners.push(owner, other);
  const campaign = await createCampaign(owner.workspaceId, owner.userId, {
    title: "Platform", company: "Synthetic", department: "Engineering", location: "Remote", employmentType: "FULL_TIME", jobDescription: "Synthetic integration role with documented technical work.",
  });
  const accept = (name: string, batch = randomUUID()) => acceptResume(owner.workspaceId, owner.userId, campaign.id, batch,
    name.split("/").at(-1)!, name.endsWith(".pdf") ? mime.pdf : mime.docx, file(name));
  try {
    await expect(accept("sample-01.pdf")).rejects.toMatchObject({ code: "APPROVAL_REQUIRED" });
    await db().$transaction([
      db().hiringCampaign.update({ where: { id: campaign.id }, data: { status: "ACTIVE" } }),
      db().requirementSet.create({ data: { campaignId: campaign.id, workspaceId: owner.workspaceId, revision: 1,
        jdRevision: 1, approvedAt: new Date(), approvedById: owner.userId } }),
    ]);
    const batch = randomUUID();
    const [first, duplicated] = await Promise.all([accept("sample-01.pdf", batch), accept("qa/duplicate.pdf", batch)]);
    expect(first.id).toBe(duplicated.id);
    expect([first.duplicate, duplicated.duplicate].sort()).toEqual([false, true]);
    const pdf = await getResume(owner.workspaceId, first.id, true);
    expect(pdf).toMatchObject({ filename: "Resume (PDF)", status: "QUEUED" });
    await expect(getResume(other.workspaceId, pdf.id, true)).rejects.toMatchObject({ status: 404 });
    await expect(getCandidate(other.workspaceId, pdf.candidateId, false)).rejects.toMatchObject({ status: 404 });
    await expect(deleteRecord(other.workspaceId, other.userId, "candidate", pdf.candidateId)).rejects.toMatchObject({ status: 404 });
    const injected = vi.spyOn(provider, "requestStructured").mockRejectedValueOnce(new AnalysisError("PROVIDER_UNAVAILABLE"));
    await processResume(owner.workspaceId, owner.userId, pdf.id);
    expect(await getResume(owner.workspaceId, pdf.id, true)).toMatchObject({ status: "FAILED", retry: "process" });
    injected.mockRestore();
    await processResume(owner.workspaceId, owner.userId, pdf.id);
    await processResume(owner.workspaceId, owner.userId, pdf.id);
    const profile = await getCandidate(owner.workspaceId, pdf.candidateId, true);
    expect(profile.contact).toBeNull();
    expect(profile.provenance?.provider).toBe("fixture");
    expect(profile.qualifications.map((item) => item.sourceOrdinal).sort()).toEqual([1, 2, 2]);
    expect(profile.sources.map((part) => part.text).join()).not.toMatch(/Avery Quill|@example\.invalid/);
    expect(await db().qualificationRun.count({ where: { documentId: pdf.id } })).toBe(1);

    const word = await accept("sample-02.docx", batch);
    await processResume(owner.workspaceId, owner.userId, word.id);
    const docx = await getResume(owner.workspaceId, word.id, false);
    expect(docx.status).toBe("COMPLETED");
    expect((await getCandidate(owner.workspaceId, docx.candidateId, false)).contact?.email).toBe("sample-02@example.invalid");

    const broken = await accept("qa/corrupt.pdf", batch);
    expect(await getResume(owner.workspaceId, broken.id, true)).toMatchObject({ status: "FAILED", retry: "upload" });
    await acceptResume(owner.workspaceId, owner.userId, campaign.id, batch, "corrupt.pdf", mime.pdf, file("qa/corrupt.pdf"), broken.id);
    expect((await db().resumeDocument.findUniqueOrThrow({ where: { id: broken.id } })).parseAttempts).toBe(2);
    expect(await db().resumeDocument.count({ where: { campaignId: campaign.id } })).toBe(3);

    await db().hiringCampaign.update({ where: { id: campaign.id }, data: { jdRevision: 2 } });
    await expect(accept("sample-03.pdf")).rejects.toMatchObject({ code: "APPROVAL_REQUIRED" });
    await deleteRecord(owner.workspaceId, owner.userId, "candidate", pdf.candidateId);
    expect(await db().qualificationRun.count({ where: { documentId: pdf.id } })).toBe(0);
    expect(await db().resumeSegment.count({ where: { documentId: pdf.id } })).toBe(0);
    expect(await db().candidateContact.findUnique({ where: { candidateId: pdf.candidateId } })).toBeNull();
  } finally { vi.restoreAllMocks(); vi.unstubAllEnvs(); }
}, 30_000);
