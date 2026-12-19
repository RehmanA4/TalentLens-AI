import { afterAll, expect, it, vi } from "vitest";
import { createOwner } from "@/lib/auth/store";
import { db } from "@/lib/db/client";
import { createCampaign } from "@/features/campaigns/data";
import { defaults } from "@/features/job-postings/model";
import { generatePosting, savePosting, studioCampaign } from "@/features/job-postings/service";
import * as provider from "@/lib/ai/provider";
import { AnalysisError } from "@/lib/ai/errors";

vi.mock("server-only", () => ({}));
const owners: Awaited<ReturnType<typeof createOwner>>[] = [];
afterAll(async () => {
  await db().workspace.deleteMany({ where: { id: { in: owners.map(owner => owner.workspaceId) } } });
  await db().user.deleteMany({ where: { id: { in: owners.map(owner => owner.userId) } } });
  await db().$disconnect();
});

it("isolates, retries, preserves versions and rejects stale posting edits", async () => {
  vi.stubEnv("APP_DATA_MODE", "synthetic_rehearsal");
  vi.stubEnv("AI_PROVIDER", "fixture");
  try {
    const owner = await createOwner({ name: "Posting tester", workspace: "Posting test" });
    const other = await createOwner({ name: "Other recruiter", workspace: "Other posting test" });
    owners.push(owner, other);
    const campaign = await createCampaign(owner.workspaceId, owner.userId, {
      title: "Platform Engineer", company: "Harborlight", department: "Engineering", location: "Remote",
      employmentType: "FULL_TIME", jobDescription: "Build TypeScript HTTP APIs.\nWrite integration tests for dispatch.",
    });
    const generate = () => generatePosting(owner.workspaceId, owner.userId, campaign.id, defaults);
    await expect(generate()).rejects.toMatchObject({ code: "APPROVAL_REQUIRED" });
    await db().hiringCampaign.update({ where: { id: campaign.id }, data: { status: "ACTIVE" } });
    await db().requirementSet.create({ data: {
      workspaceId: owner.workspaceId, campaignId: campaign.id, revision: 1, jdRevision: 1, approvedAt: new Date(),
      requirements: { create: { description: "Build TypeScript HTTP APIs.", priority: "REQUIRED", category: "TECHNICAL", displayOrder: 0 } },
    } });
    await expect(generatePosting(other.workspaceId, other.userId, campaign.id, defaults)).rejects.toMatchObject({ status: 404 });
    await expect(studioCampaign(other.workspaceId, campaign.id)).rejects.toMatchObject({ status: 404 });
    const failure = vi.spyOn(provider, "requestStructured").mockRejectedValueOnce(new AnalysisError("PROVIDER_UNAVAILABLE"));
    await expect(generate()).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    expect(await db().jobPosting.count({ where: { campaignId: campaign.id } })).toBe(0);
    failure.mockRestore();
    const draft = await generate();
    expect(draft).toMatchObject({ provider: "fixture", status: "DRAFT", stale: false, jdRevision: 1 });
    expect(draft.variants).toHaveLength(7);
    const edit = { platform: "LINKEDIN" as const, updatedAt: draft.updatedAt, content: "# Platform engineer\nBuild TypeScript HTTP APIs." };
    await expect(savePosting(other.workspaceId, other.userId, draft.id, edit)).rejects.toMatchObject({ status: 404 });
    const saved = await savePosting(owner.workspaceId, owner.userId, draft.id, edit);
    expect(saved.variants.find(item => item.platform === "LINKEDIN")).toMatchObject({ edited: edit.content, generated: expect.stringContaining("The opportunity") });
    await expect(savePosting(owner.workspaceId, owner.userId, draft.id, edit)).rejects.toMatchObject({ code: "POSTING_CHANGED" });
    const regenerated = await generate();
    expect(regenerated.id).not.toBe(draft.id);
    expect((await studioCampaign(owner.workspaceId, campaign.id)).drafts).toHaveLength(2);
    await db().hiringCampaign.update({ where: { id: campaign.id }, data: { jdRevision: 2 } });
    expect((await studioCampaign(owner.workspaceId, campaign.id)).drafts.every(item => item.stale)).toBe(true);
    await expect(savePosting(owner.workspaceId, owner.userId, draft.id, { ...edit, updatedAt: saved.updatedAt })).rejects.toMatchObject({ status: 409 });
    expect(await db().auditEvent.count({ where: { workspaceId: owner.workspaceId, action: "POSTING_EDITED" } })).toBe(1);
  } finally { vi.restoreAllMocks(); vi.unstubAllEnvs(); }
});
