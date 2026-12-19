import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { findSession } from "../../src/lib/auth/store";
import { db } from "../../src/lib/db/client";
import { sampleJd } from "../../src/features/campaigns/jd-sample";

test("prepares a sourced interview kit and records recruiter-controlled pipeline feedback", async ({ page, baseURL }, info) => {
  const origin = baseURL!;
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/login");
  await page.getByRole("button", { name: "Open a synthetic demo workspace" }).click();
  await expect(page).toHaveURL(/dashboard$/);
  const token = (await page.context().cookies()).find(cookie => cookie.name === "talentlens");
  const session = await findSession(token?.value);
  if (!session) throw Error("Synthetic demo session missing");
  try {
    const created = await page.request.post("/api/v1/campaigns", { headers: { origin }, data: {
      title: "Platform Software Engineer", company: "Harborlight Systems", department: "Platform Engineering",
      location: "Remote in Canada", employmentType: "FULL_TIME", jobDescription: sampleJd,
    } });
    expect(created.status()).toBe(201);
    const { id } = (await created.json()).data;
    const campaignPath = `/api/v1/campaigns/${id}`;
    await db().hiringCampaign.update({ where: { id }, data: { status: "ACTIVE" } });
    await db().requirementSet.create({ data: {
      campaignId: id, workspaceId: session.workspace.id, revision: 1, jdRevision: 1, approvedAt: new Date(),
      requirements: { create: [
        { title: "TypeScript API development", description: "Design and maintain TypeScript HTTP APIs backed by PostgreSQL.",
          priority: "REQUIRED", category: "TECHNICAL", displayOrder: 0 },
        { title: "Automated integration testing", description: "Write automated integration tests for dispatch and inventory workflows.",
          priority: "REQUIRED", category: "TECHNICAL", displayOrder: 1 },
      ] },
    } });
    const uploaded = await page.request.post(campaignPath + "/resumes", {
      headers: { origin, "content-type": "application/pdf", "x-resume-filename": "sample-01.pdf", "x-resume-batch": randomUUID() },
      data: readFileSync(new URL("../../fixtures/resumes/sample-01.pdf", import.meta.url)),
    });
    expect(uploaded.status()).toBe(201);
    const resume = (await uploaded.json()).data.document;
    const processed = await page.request.post(`/api/v1/resumes/${resume.id}/process`, { headers: { origin } });
    expect((await processed.json()).data.status).toBe("COMPLETED");
    const evidencePath = `/api/v1/candidates/${resume.candidateId}/evidence`;
    const matched = await page.request.post(evidencePath, { headers: { origin } });
    expect(matched.ok()).toBe(true);
    const match = (await matched.json()).data;
    expect((await page.request.patch(evidencePath, { headers: { origin }, data: {
      action: "shortlist", runId: match.analysis.id, selected: true, notes: "",
    } })).ok()).toBe(true);
    await page.goto(`/interviews?campaignId=${id}`);
    await expect(page.getByRole("combobox", { name: "Candidate" })).toHaveValue(resume.candidateId);
    await page.getByRole("button", { name: "Generate interview kit", exact: true }).click();
    await expect(page.getByText("Synthetic demo interview kit", { exact: true })).toBeVisible();
    const first = page.getByRole("article", { name: "Question 1", exact: true });
    // The synthetic fixture puts an evidence verification question first.
    await first.getByText("Inspect supporting evidence", { exact: true }).click();
    const quote = first.locator("blockquote");
    await expect(quote).toBeVisible();
    await expect(quote).toContainText("TypeScript and PostgreSQL");
    await first.getByText("Question details and editing", { exact: true }).click();
    await first.getByRole("textbox", { name: "Question text" }).fill("Explain your role delivering the cited API work.");
    await page.getByRole("button", { name: "Save interview kit", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: /^Kit saved$/ })).toBeVisible();
    await page.reload();
    await expect(first.getByRole("heading")).toContainText("Explain your role delivering the cited API work.");
    const pendingDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export Markdown" }).click();
    const downloaded = await pendingDownload;
    expect(await readFile(await downloaded.path(), "utf8")).toContain("Explain your role delivering the cited API work.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `screenshots/phase-5-interview-${info.project.name}.png`, fullPage: true });

    await page.getByRole("link", { name: "Hiring pipeline", exact: true }).click();
    const card = page.getByRole("article", { name: match.alias, exact: true });
    await card.getByText("Stage and recruiter notes", { exact: true }).click();
    await card.getByRole("combobox", { name: "Next stage" }).selectOption("INTERVIEW");
    await card.getByLabel("Interview date and time (UTC)").fill("2026-12-20T08:30");
    await card.getByRole("button", { name: "Move candidate", exact: true }).click();
    await expect(card.getByText("Interview planned", { exact: true })).toBeVisible();
    await expect(card.getByText(/Interview planned for.*8:30.*UTC/)).toBeVisible();
    await card.getByText("Interview feedback", { exact: true }).click();
    await card.getByRole("checkbox", { name: "Interview completed" }).check();
    await card.getByRole("textbox", { name: "Skills demonstrated" }).fill("Explained transaction boundaries.");
    await card.getByRole("textbox", { name: "Observation for TypeScript API development" }).fill("Explained request validation.");
    await card.getByRole("combobox", { name: "Recruiter decision" }).selectOption("HOLD");
    await card.getByRole("textbox", { name: "Decision rationale" }).fill("Clarify who owned deployment.");
    const recorded = page.waitForResponse(response => response.request().method() === "POST" && response.url().endsWith("/pipeline"));
    await card.getByRole("button", { name: "Record feedback" }).click();
    expect((await recorded).status()).toBe(201);
    await expect(card.getByText("Interview planned", { exact: true })).toBeVisible();
    await expect(card.getByRole("status")).toHaveCount(0);
    await card.getByText("Interview feedback", { exact: true }).click();
    await expect(card.getByRole("textbox", { name: "Skills demonstrated" })).toHaveValue("Explained transaction boundaries.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `screenshots/phase-5-pipeline-${info.project.name}.png`, fullPage: true });
    expect(errors).toEqual([]);
  } finally {
    await db().workspace.delete({ where: { id: session.workspace.id } });
    await db().user.delete({ where: { id: session.user.id } });
  }
});
