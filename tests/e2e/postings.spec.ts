import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { findSession } from "../../src/lib/auth/store";
import { db } from "../../src/lib/db/client";
import { sampleJd } from "../../src/features/campaigns/jd-sample";

test("generates, edits, copies and exports a platform-specific advertisement", async ({ page, baseURL }, info) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await page.addInitScript(() => localStorage.setItem("talentlens-theme", "dark"));
  await page.goto("/login");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Open a synthetic demo workspace" }).click();
  await expect(page).toHaveURL(/dashboard$/);
  const token = (await page.context().cookies()).find(cookie => cookie.name === "talentlens");
  const session = await findSession(token?.value);
  if (!session) throw Error("Synthetic demo session missing");
  try {
    const created = await page.request.post("/api/v1/campaigns", { headers: { origin: baseURL! }, data: {
      title: "Platform Software Engineer", company: "Harborlight Systems", department: "Platform Engineering",
      location: "Remote in Canada", employmentType: "FULL_TIME", jobDescription: sampleJd,
    } });
    expect(created.status()).toBe(201);
    const { id } = (await created.json()).data;
    await db().hiringCampaign.update({ where: { id }, data: { status: "ACTIVE" } });
    await db().requirementSet.create({ data: {
      campaignId: id, workspaceId: session.workspace.id, revision: 1, jdRevision: 1, approvedAt: new Date(),
      requirements: { create: { description: "Design and maintain TypeScript HTTP APIs backed by PostgreSQL.",
        priority: "REQUIRED", category: "TECHNICAL", displayOrder: 0 } },
    } });
    await page.goto("/job-postings");
    await expect(page.getByRole("combobox", { name: "Hiring campaign" })).toHaveValue(id);
    await page.getByRole("button", { name: "Toggle color theme" }).click();
    await page.getByRole("textbox", { name: "Application instructions" }).fill("Apply at https://example.invalid/platform.");
    await page.getByRole("button", { name: "Generate advertisement", exact: true }).click();
    await expect(page.getByText("Synthetic demo generation")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Recommended platforms" })).toBeVisible();
    const indeed = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Indeed", exact: true }) });
    await expect(indeed.getByRole("link", { name: "Platform website" })).toHaveAttribute("href",
      "https://www.indeed.com/hire/resources/howtohub/how-to-write-a-job-description");
    await page.getByRole("button", { name: "Use LinkedIn variant" }).click();
    await expect(page.getByRole("combobox", { name: "Posting variant" })).toHaveValue("LINKEDIN");
    const editor = page.getByRole("textbox", { name: "Advertisement content" });
    await expect(editor).toHaveValue(/## The opportunity/);
    const edited = await editor.inputValue() + "\n\nPlease tell us about a relevant project.";
    await editor.fill(edited);
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: /^Draft saved$/ })).toBeVisible();
    await page.reload();
    await page.getByRole("combobox", { name: "Posting variant" }).selectOption("LINKEDIN");
    await expect(editor).toHaveValue(edited);
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByRole("button", { name: "Copy", exact: true }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("Please tell us about a relevant project.");
    for (const [button, extension] of [["Export Markdown", ".md"], ["Export plain text", ".txt"]]) {
      const pending = page.waitForEvent("download");
      await page.getByRole("button", { name: button }).click();
      const download = await pending;
      expect(download.suggestedFilename().endsWith(extension)).toBe(true);
      const file = await readFile(await download.path(), "utf8");
      expect(file).toContain("Please tell us about a relevant project.");
      expect(file.startsWith("# ")).toBe(extension === ".md");
    }
    await page.getByRole("button", { name: "Toggle color theme" }).click();
    await page.screenshot({ path: `screenshots/phase-6-studio-${info.project.name}.png`, fullPage: true,
      style: "[data-sonner-toaster] { visibility: hidden !important; }" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await db().workspace.delete({ where: { id: session.workspace.id } });
    await db().user.delete({ where: { id: session.user.id } });
  }
});
