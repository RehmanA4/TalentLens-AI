import { afterAll, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createOwner } from "@/lib/auth/store";
import { db } from "@/lib/db/client";
import { changeCampaign, createCampaign, ownCampaign } from "@/features/campaigns/data";
import { analyseCampaign, analysisSnapshot, reserveAnalysis } from "@/features/campaigns/jd-analysis";
import { changeRequirements, currentDraft } from "@/features/campaigns/requirement-review";
import { sampleJd } from "@/features/campaigns/jd-sample";

const owners: { userId: string; workspaceId: string }[] = [];
const sample = { title: "Integration role", company: "Synthetic Co", department: "Engineering", location: "Remote", employmentType: "FULL_TIME" as const, jobDescription: sampleJd };

afterAll(async () => {
  await db().workspace.deleteMany({ where: { id: { in: owners.map((owner) => owner.workspaceId) } } });
  await db().user.deleteMany({ where: { id: { in: owners.map((owner) => owner.userId) } } });
  await db().$disconnect();
});

it("persists fixture analysis, edits and approves a versioned set, and preserves approval on JD changes", async () => {
  vi.stubEnv("AI_PROVIDER", "fixture");
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("OPENAI_COMPATIBLE_API_KEY", "");
  const a = await createOwner({ name: "Test owner", workspace: "JD integration" });
  const b = await createOwner({ name: "Other owner", workspace: "Other integration" });
  owners.push(a, b);
  const campaign = await createCampaign(a.workspaceId, a.userId, sample);
  const id = campaign.id;
  try {
    expect(await ownCampaign(b.workspaceId, id)).toBeNull();
    await expect(analyseCampaign(b.workspaceId, b.userId, id, 1)).rejects.toMatchObject({ status: 404 });
    await analyseCampaign(a.workspaceId, a.userId, id, 1);
    expect(await analysisSnapshot(a.workspaceId, id, 1)).toMatchObject({ provider: "fixture", status: "COMPLETED" });
    const draft = () => currentDraft(db(), a.workspaceId, id, 1);
    const initial = (await draft())!;
    const token = (set: NonNullable<Awaited<ReturnType<typeof draft>>>) => ({ setId: set.id, version: set.version });
    const initialToken = token(initial);
    expect(initial.requirements).toHaveLength(5);
    expect(initial.requirements[0]).toMatchObject({ origin: "AI_EXTRACTED", sourceLine: 5 });
    expect((await ownCampaign(a.workspaceId, id))?.requirementSets).toHaveLength(0);
    await expect(changeRequirements(a.workspaceId, a.userId, id, { action: "approve", draft: initialToken })).rejects.toMatchObject({ code: "REVIEW_REQUIRED" });
    const value = { title: "HTTP API documentation", description: "Write practical API documentation.", priority: "PREFERRED" as const, category: "TECHNICAL" as const };
    await changeRequirements(a.workspaceId, a.userId, id, { action: "edit", draft: initialToken, id: initial.requirements[0].id, value });
    expect((await draft())?.requirements[0]).toMatchObject({ origin: "RECRUITER_EDITED", sourceExcerpt: null });
    await expect(changeRequirements(a.workspaceId, a.userId, id, { action: "add", draft: initialToken, jdRevision: 1, value })).rejects.toMatchObject({ code: "VERSION_MISMATCH" });
    await changeRequirements(a.workspaceId, a.userId, id, { action: "add", draft: token((await draft())!), jdRevision: 1, value: { ...value, title: "Testing playbooks" } });
    await changeRequirements(a.workspaceId, a.userId, id, { action: "remove", draft: token((await draft())!), id: initial.requirements[4].id });
    for (const item of (await draft())!.requirements) {
      await changeRequirements(a.workspaceId, a.userId, id, { action: "review", draft: token((await draft())!), id: item.id });
    }
    await changeRequirements(a.workspaceId, a.userId, id, { action: "approve", draft: token((await draft())!) });
    const approved = (await ownCampaign(a.workspaceId, id))!;
    expect(approved.status).toBe("ACTIVE");
    expect(approved.requirementSets[0].sourceProvider).toBe("fixture");
    expect(approved.requirementSets[0].requirements).toHaveLength(5);
    await changeCampaign(a.workspaceId, a.userId, id, { ...sample, jobDescription: sampleJd + "\nClarify seniority.", action: "edit", updatedAt: approved.updatedAt.toISOString() });
    const changed = (await ownCampaign(a.workspaceId, id))!;
    expect(changed.jdRevision).toBe(2);
    expect(changed.requirementSets[0].id).toBe(approved.requirementSets[0].id);
    expect(await analysisSnapshot(a.workspaceId, id, 2)).toMatchObject({ status: "STALE" });
    await changeCampaign(a.workspaceId, a.userId, id, { action: "archive", updatedAt: changed.updatedAt.toISOString() });
    const archived = (await ownCampaign(a.workspaceId, id))!;
    expect(archived.status).toBe("CLOSED");
    await changeCampaign(a.workspaceId, a.userId, id, { action: "delete", title: archived.title, updatedAt: archived.updatedAt.toISOString() });
    expect(await ownCampaign(a.workspaceId, id)).toBeNull();
    expect(await db().jobDescriptionAnalysis.count({ where: { campaignId: id } })).toBe(0);
  } finally { vi.unstubAllEnvs(); }
});

it("serializes concurrent reservations for one campaign", async () => {
  const owner = await createOwner({ name: "Reservation owner", workspace: "Reservations" });
  owners.push(owner);
  const campaign = await createCampaign(owner.workspaceId, owner.userId, sample);
  const reserve = () => reserveAnalysis(owner.workspaceId, campaign.id, 1, { kind: "fixture", model: null });
  const results = await Promise.allSettled([reserve(), reserve()]);
  expect(results.filter((item) => item.status === "fulfilled")).toHaveLength(1);
  expect(results.find((item) => item.status === "rejected")).toMatchObject({ reason: { code: "ANALYSIS_RUNNING" } });
});
