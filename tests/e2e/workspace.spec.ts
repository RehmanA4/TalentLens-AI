import { randomUUID } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { createOwner, findSession } from "../../src/lib/auth/store";
import { db } from "../../src/lib/db/client";

const password = "Synthetic-test-account!2026";
const email = () => `recruiter-${randomUUID()}@example.test`;
const links = [
  ["Hiring Campaigns", /Hiring Campaigns/], ["Candidates", /^Candidates$/], ["Resume Upload", /Resume Upload/],
  ["Recruitment Pipeline", /Recruitment Pipeline/], ["Interview Preparation", /Interview Preparation/],
  ["Job Posting Studio", /Job Posting Studio/], ["Settings", /^Settings$/],
] as const;

async function signIn(page: Page, address: string) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(address);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test("protected dashboard, navigation, manual criteria, isolation, and sign-out", async ({ page, browser, request }, info) => {
  const address = email();
  const first = await createOwner({ email: address, password, name: "Demo Recruiter", workspace: "Harborlight Recruiting" });
  const secondAddress = email();
  const second = await createOwner({ email: secondAddress, password, name: "Other Recruiter", workspace: "Separate Workspace" });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  const context = await browser.newContext();
  const mobile = info.project.name === "mobile";
  try {
    const health = await request.get("/api/health");
    expect(health.status()).toBe(200);
    expect(await health.json()).toMatchObject({ status: "healthy", database: "connected" });
    expect((await request.get("/api/v1/campaigns")).status()).toBe(401);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login$/);
    await signIn(page, address);
    await expect(page.getByRole("heading", { name: "Welcome, Demo" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "No hiring campaigns yet" })).toBeVisible();
    await page.screenshot({ path: `screenshots/phase-1-dashboard-${info.project.name}.png`, fullPage: true });
    if (!mobile) {
      await page.getByRole("button", { name: "Collapse sidebar" }).click();
      await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
      await page.getByRole("button", { name: "Expand sidebar" }).click();
    }
    for (const [label, heading] of links) {
      if (mobile) await page.getByRole("button", { name: "Open navigation" }).click();
      await page.getByRole("navigation", { name: "Workspace pages" }).getByRole("link", { name: label, exact: true }).click();
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    await page.goto("/campaigns/new");
    await page.getByLabel("Job title").fill("Platform Software Engineer");
    await page.getByLabel("Company").fill("Harborlight Systems");
    await page.getByLabel("Department").fill("Engineering");
    await page.getByLabel("Location").fill("Remote");
    await page.getByLabel("Job description").fill("Build TypeScript APIs and document their PostgreSQL integration behavior.");
    await page.getByRole("button", { name: "Create hiring campaign" }).click();
    await expect(page.getByRole("heading", { name: "Platform Software Engineer" })).toBeVisible();
    await page.getByRole("button", { name: "Add requirement", exact: true }).click();
    await page.getByLabel("Requirement title").fill("TypeScript REST APIs");
    await page.getByLabel("Requirement description").fill("Implement and test TypeScript REST APIs");
    await page.getByRole("button", { name: "Save requirement" }).click();
    await page.getByRole("button", { name: "Approve requirement", exact: true }).click();
    await page.getByRole("button", { name: "Approve reviewed requirements" }).click();
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Approved requirements" })).toBeVisible();
    await page.screenshot({ path: `screenshots/phase-1-campaign-${info.project.name}.png`, fullPage: true });
    const other = await context.newPage();
    await signIn(other, secondAddress);
    const campaignPath = new URL(page.url()).pathname;
    const result = await other.request.get(`/api/v1${campaignPath}`);
    expect(result.status()).toBe(404);
    await other.goto(campaignPath);
    await expect(other.getByText("Campaign unavailable", { exact: true })).toBeVisible();
    const otherCampaigns = await other.request.get("/api/v1/campaigns");
    expect(await otherCampaigns.json()).toEqual({ data: { items: [] } });
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/campaigns");
    await expect(page).toHaveURL(/\/login$/);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
    await db().workspace.deleteMany({ where: { id: { in: [first.workspaceId, second.workspaceId] } } });
    await db().user.deleteMany({ where: { id: { in: [first.userId, second.userId] } } });
  }
});

test("public demo visitors receive isolated synthetic workspaces", async ({ page, browser }) => {
  const visitor = await browser.newContext();
  const owners = [];
  try {
    for (const currentPage of [page, await visitor.newPage()]) {
      await currentPage.goto("/login");
      await currentPage.getByRole("button", { name: "Open a synthetic demo workspace" }).click();
      await expect(currentPage).toHaveURL(/\/dashboard$/);
      const token = (await currentPage.context().cookies()).find((cookie) => cookie.name === "talentlens");
      expect(token).toMatchObject({ httpOnly: true, sameSite: "Lax" });
      const owner = await findSession(token?.value);
      if (!owner) throw new Error("Demo session was not persisted");
      owners.push(owner);
      await expect(currentPage.getByRole("heading", { name: "No hiring campaigns yet" })).toBeVisible();
    }
    expect(owners[0].workspace.id).not.toBe(owners[1].workspace.id);
  } finally {
    await visitor.close();
    await db().workspace.deleteMany({ where: { id: { in: owners.map((owner) => owner.workspace.id) } } });
    await db().user.deleteMany({ where: { id: { in: owners.map((owner) => owner.user.id) } } });
  }
});
