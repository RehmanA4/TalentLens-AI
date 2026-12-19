import { afterAll, expect, it, vi } from "vitest";
import { commandAgentRun, getAgentRun, planAgentRun } from "@/features/agent/service";
import { createCampaign } from "@/features/campaigns/data";
import * as posting from "@/features/job-postings/service";
import { AnalysisError } from "@/lib/ai/errors";
import { createOwner } from "@/lib/auth/store";
import { db } from "@/lib/db/client";

vi.mock("server-only", () => ({}));
const owners: Awaited<ReturnType<typeof createOwner>>[] = [];
afterAll(async () => {
  await db().workspace.deleteMany({ where: { id: { in: owners.map(owner => owner.workspaceId) } } });
  await db().user.deleteMany({ where: { id: { in: owners.map(owner => owner.userId) } } });
  await db().$disconnect();
});

it("enforces approval and workspace scope, claims once, and preserves a bounded recovery and artifact", async () => {
  vi.stubEnv("APP_DATA_MODE", "synthetic_rehearsal");
  vi.stubEnv("AI_PROVIDER", "fixture");
  try {
    const owner = await createOwner({ name: "Agent tester", workspace: "Agent test" });
    const other = await createOwner({ name: "Other recruiter", workspace: "Other agent test" });
    owners.push(owner, other);
    const scope = { workspaceId: owner.workspaceId, actorId: owner.userId };
    const outsider = { workspaceId: other.workspaceId, actorId: other.userId };
    const campaign = await createCampaign(scope.workspaceId, scope.actorId, {
      title: "Platform role", company: "Harborlight", department: "Engineering", location: "Remote",
      employmentType: "FULL_TIME", jobDescription: "Build TypeScript APIs and write integration tests.",
    });
    await db().hiringCampaign.update({ where: { id: campaign.id }, data: { status: "ACTIVE" } });
    await db().requirementSet.create({ data: {
      workspaceId: scope.workspaceId, campaignId: campaign.id, revision: 1, jdRevision: 1, approvedAt: new Date(),
      requirements: { create: { description: "Build TypeScript APIs.", category: "TECHNICAL", priority: "REQUIRED", displayOrder: 0 } },
    } });
    const params = { campaignId: campaign.id, candidateIds: [], instruction: "Generate a LinkedIn job advertisement and recommend platforms." };
    await expect(planAgentRun(outsider, params)).rejects.toMatchObject({ status: 404 });
    const run = await planAgentRun(scope, params);
    const command = (action: "approve" | "advance" | "retry", version: number) => commandAgentRun(scope, run.id, { action, version });
    await expect(getAgentRun(outsider.workspaceId, run.id)).rejects.toMatchObject({ status: 404 });
    await expect(command("advance", run.version)).rejects.toMatchObject({ code: "APPROVAL_REQUIRED" });
    const approved = await command("approve", run.version);
    const providerFailure = vi.spyOn(posting, "generatePosting").mockRejectedValueOnce(new AnalysisError("PROVIDER_UNAVAILABLE"));
    await command("advance", approved.version);
    providerFailure.mockRestore();
    const failed = await getAgentRun(scope.workspaceId, run.id);
    expect(failed.status).toBe("FAILED");
    expect(failed.steps.map(item => item.status)).toEqual(["FAILED", "PENDING"]);
    expect(await db().jobPosting.count({ where: { campaignId: campaign.id } })).toBe(0);
    const retry = await command("retry", failed.version);
    expect(retry.recoveryUsed).toBe(true);
    await Promise.all([command("advance", retry.version), command("advance", retry.version)]);
    expect(await db().jobPosting.count({ where: { campaignId: campaign.id } })).toBe(1);
    const next = await getAgentRun(scope.workspaceId, run.id);
    const done = await command("advance", next.version);
    expect(done.status).toBe("COMPLETED");
    expect(done.steps[0].results[0].links[0].href).toContain("channel=LINKEDIN");
    expect(done.steps[1].results[0].lines.length).toBeGreaterThan(0);
    await expect(command("retry", done.version)).rejects.toMatchObject({ code: "RECOVERY_UNAVAILABLE" });
  } finally { vi.restoreAllMocks(); vi.unstubAllEnvs(); }
});
