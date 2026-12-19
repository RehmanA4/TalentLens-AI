import { expect, test } from "@playwright/test";
import { findSession } from "../../src/lib/auth/store";
import { db } from "../../src/lib/db/client";

test("approves and executes a real agent plan, then opens its LinkedIn artifact", async ({ page, baseURL }, info) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Open a synthetic demo workspace" }).click();
  await expect(page).toHaveURL(/dashboard$/);
  const session = await findSession((await page.context().cookies()).find(cookie => cookie.name === "talentlens")?.value);
  if (!session) throw Error("Missing synthetic session");
  try {
    const created = await page.request.post("/api/v1/campaigns", { headers: { origin: baseURL! }, data: {
      title: "Synthetic Platform Engineer", company: "Harborlight", department: "Engineering", location: "Remote",
      employmentType: "FULL_TIME", jobDescription: "Build TypeScript APIs. Write automated integration tests for dispatch.",
    } });
    expect(created.status()).toBe(201);
    const { id } = (await created.json()).data;
    await db().hiringCampaign.update({ where: { id }, data: { status: "ACTIVE" } });
    await db().requirementSet.create({ data: {
      workspaceId: session.workspace.id, campaignId: id, revision: 1, jdRevision: 1, approvedAt: new Date(),
      requirements: { create: { description: "Build TypeScript APIs.", priority: "REQUIRED", category: "TECHNICAL", displayOrder: 0 } },
    } });
    await page.getByRole("link", { name: "Open Agent Command Center", exact: true }).click();
    await expect(page.getByRole("combobox", { name: "Hiring campaign" })).toHaveValue(id);
    const plan = page.getByRole("button", { name: "Generate plan", exact: true });
    await expect(plan).toBeDisabled();
    await page.getByRole("button", { name: "Generate a LinkedIn job advertisement and recommend recruitment platforms.", exact: true }).click();
    await expect(plan).toBeEnabled();
    await page.route("**/api/v1/agent-runs", route => route.fulfill({
      status: 503, json: { error: { code: "PROVIDER_UNAVAILABLE", message: "Provider temporarily unavailable." } },
    }), { times: 1 });
    await plan.click();
    await expect(page.getByRole("alert").filter({ hasText: "Provider temporarily unavailable." })).toBeVisible();
    await expect(page.getByText("Updating agent run…", { exact: true })).toHaveCount(0);
    await expect(plan).toBeEnabled();
    await plan.click();
    const approve = page.getByRole("button", { name: "Approve and execute" });
    await expect(approve).toBeVisible();
    expect(await db().jobPosting.count({ where: { campaignId: id } })).toBe(0);
    await approve.click();
    await expect(page.getByText(/2 of 2 tools completed/)).toBeVisible();
    await expect(page.getByText("LinkedIn draft saved")).toBeVisible();
    await expect(page.getByText("Curated publishing recommendations")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    await page.screenshot({ path: `test-results/phase-8-agent-${info.project.name}.png`, fullPage: true });
    await page.getByRole("link", { name: "Open job advertisement" }).click();
    await expect(page.getByRole("combobox", { name: "Posting variant" })).toHaveValue("LINKEDIN");
    await expect(page.getByRole("textbox", { name: "Advertisement content" })).toHaveValue(/Build TypeScript APIs/);
  } finally {
    await db().workspace.delete({ where: { id: session.workspace.id } });
    await db().user.delete({ where: { id: session.user.id } });
  }
});
