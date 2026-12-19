import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { db } from "../../src/lib/db/client";
import { findSession } from "../../src/lib/auth/store";

const captureStyle = "[data-sonner-toaster] { visibility: hidden !important; }";

test("processes synthetic resumes, reviews campaign evidence, compares candidates and shortlists manually", async ({ page, request, baseURL }, info) => {
  const viewport = info.project.name;
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/login");
  await page.getByRole("button", { name: "Open a synthetic demo workspace" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const token = (await page.context().cookies()).find((cookie) => cookie.name === "talentlens");
  const session = await findSession(token?.value);
  if (!session) throw new Error("Synthetic session unavailable");
  try {
    await page.getByRole("link", { name: "Create campaign", exact: true }).click();
    await page.getByLabel("Job title").fill("Platform Software Engineer");
    await page.getByLabel("Company").fill("Harborlight Systems");
    await page.getByLabel("Department").fill("Platform Engineering");
    await page.getByLabel("Location").fill("Remote in Canada");
    await page.getByRole("button", { name: "Use synthetic sample description" }).click();
    await page.getByRole("button", { name: "Create hiring campaign" }).click();
    const editor = page.getByRole("region", { name: "Job description editor" });
    await editor.getByRole("button", { name: "Analyse synthetic sample" }).click();
    await expect(page.getByRole("region", { name: "Analysis results" }).getByText("Synthetic demo analysis", { exact: true })).toBeVisible();
    const review = page.getByRole("region", { name: "Requirement review" });
    for (let reviewed = 1; reviewed <= 5; reviewed++) {
      await review.getByRole("button", { name: "Approve requirement", exact: true }).first().click();
      await expect(review.getByText(`${reviewed} of 5 reviewed`, { exact: true })).toBeVisible();
    }
    await review.getByRole("button", { name: "Approve reviewed requirements" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByText("Campaign ready for resume processing.")).toBeVisible();
    const campaignId = new URL(page.url()).pathname.split("/").at(-1)!;
    await page.getByRole("link", { name: "Open resume workspace" }).click();
    await expect(page.getByRole("heading", { name: "Resume Upload" })).toBeVisible();
    await page.screenshot({ path: `screenshots/phase-3-upload-${viewport}.png`, fullPage: true, style: captureStyle });

    // Parse a genuine sample, simulate a transient provider failure, then retry through the UI.
    const initial = await page.request.post(`/api/v1/campaigns/${campaignId}/resumes`, {
      headers: { origin: baseURL!, "content-type": "application/pdf", "x-resume-filename": "sample-01.pdf", "x-resume-batch": randomUUID() },
      data: readFileSync(new URL("../../fixtures/resumes/sample-01.pdf", import.meta.url)),
    });
    expect(initial.status()).toBe(201);
    const first = (await initial.json()).data.document as { id: string; candidateId: string; status: string };
    expect(first.status).toBe("QUEUED");
    expect((await request.get(`/api/v1/candidates/${first.candidateId}/evidence`)).status()).toBe(401);
    await db().resumeDocument.update({ where: { id: first.id }, data: { processing: "FAILED", processingError: "PROVIDER_UNAVAILABLE", extractAttempts: 1 } });
    await page.reload();
    await page.getByRole("button", { name: "Retry processing", exact: true }).click();
    const documents = page.getByRole("region", { name: "Document processing" });
    await expect(documents.getByText("Completed", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Load sample resumes" }).click();
    await expect(page.getByText("sample-08.docx", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Upload and process" }).click();
    await expect(page.getByRole("button", { name: "Stop pending files" })).toBeVisible();
    await page.screenshot({ path: `screenshots/phase-3-processing-${viewport}.png`, fullPage: true, style: captureStyle });
    await expect(documents.getByText("Completed", { exact: true })).toHaveCount(8, { timeout: 45_000 });
    await expect(page.getByText("Already uploaded to this campaign", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Stop pending files" })).toHaveCount(0);
    await page.screenshot({ path: `screenshots/phase-3-completion-${viewport}.png`, fullPage: true, style: captureStyle });

    await page.getByRole("link", { name: "View candidates", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Candidates", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "View profile", exact: true })).toHaveCount(8);
    await page.screenshot({ path: `screenshots/phase-3-candidates-${viewport}.png`, fullPage: true, style: captureStyle });
    await page.locator(`a[href="/candidates/${first.candidateId}?blind=1"]`).filter({ hasText: "View profile" }).click();
    await expect(page.getByText("Synthetic demo extraction", { exact: true })).toBeVisible();
    await expect(page.getByText("Blind screening enabled", { exact: false })).toBeVisible();
    await expect(page.getByText("sample-01@example.invalid", { exact: false })).toHaveCount(0);
    await page.screenshot({ path: `screenshots/phase-3-profile-${viewport}.png`, fullPage: true, style: captureStyle });
    await page.getByRole("button", { name: "Inspect source", exact: true }).first().click();
    const viewer = page.getByRole("region", { name: "Source evidence viewer" });
    await expect(viewer.locator("mark")).toBeVisible();
    await viewer.screenshot({ path: `screenshots/phase-3-source-${viewport}.png`, style: captureStyle });
    await page.getByRole("link", { name: "Reveal contact details" }).click();
    await expect(page.getByText("sample-01@example.invalid", { exact: false })).toBeVisible();
    await page.getByRole("link", { name: "Enable blind screening" }).click();
    await expect(page.getByText("sample-01@example.invalid", { exact: false })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await page.getByRole("link", { name: "Campaign evidence matrix" }).click();
    await page.getByRole("button", { name: "Analyse eligible candidates" }).click();
    await expect(page.getByRole("status").filter({ hasText: "8 completed · 0 failed" })).toBeVisible({ timeout: 45_000 });
    const matrix = page.getByRole("region", { name: "Scrollable evidence matrix" });
    await expect(matrix.getByRole("row")).toHaveCount(9);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `screenshots/phase-4-matrix-${viewport}.png`, fullPage: true, style: captureStyle });
    await page.getByRole("checkbox", { name: "TypeScript API development" }).check();
    await page.getByRole("combobox", { name: "Evidence status", exact: true }).selectOption("SUPPORTED");
    await expect(matrix.getByRole("row")).toHaveCount(2);
    await page.getByRole("button", { name: "Reset filters" }).click();
    await expect(matrix.getByRole("row")).toHaveCount(9);

    await matrix.getByRole("checkbox").nth(0).check();
    await matrix.getByRole("checkbox").nth(1).check();
    await page.getByRole("button", { name: "Compare selected" }).click();
    await expect(page.getByRole("heading", { name: "Compare candidates" })).toBeVisible();
    await expect(page.getByText("Documented qualifications", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `screenshots/phase-4-comparison-${viewport}.png`, fullPage: true, style: captureStyle });
    await page.getByRole("link", { name: "Back to evidence matrix" }).click();
    const cell = matrix.getByRole("link", { name: /TypeScript API development · Supported$/ });
    await cell.click();
    const evidence = page.getByRole("region", { name: "Candidate requirement evidence" });
    await expect(evidence.getByText("Synthetic demo evidence", { exact: true })).toBeVisible();
    await page.screenshot({ path: `screenshots/phase-4-profile-${viewport}.png`, fullPage: true, style: captureStyle });
    await evidence.getByRole("button", { name: "View evidence source", exact: true }).first().click();
    await expect(viewer.locator("mark")).toHaveText(/TypeScript and PostgreSQL/);
    await viewer.screenshot({ path: `screenshots/phase-4-source-${viewport}.png`, style: captureStyle });
    await evidence.getByLabel("Review notes").fill("Ask for an example of dispatch API ownership.");
    await evidence.getByRole("button", { name: "Complete candidate review" }).click();
    await expect(evidence.getByText("Review completed", { exact: true })).toBeVisible();
    await evidence.getByRole("button", { name: "Shortlist candidate", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
    await expect(evidence.getByRole("button", { name: "Undo shortlist" })).toBeVisible();
    await page.screenshot({ path: `screenshots/phase-4-shortlist-${viewport}.png`, fullPage: true, style: captureStyle });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.goto("/dashboard");
    await expect(page.getByText("Manually shortlisted", { exact: true })).toBeVisible();
    expect(await db().candidate.count({ where: { workspaceId: session.workspace.id, stage: "SHORTLISTED" } })).toBe(1);
    expect(errors).toEqual([]);
  } finally {
    await db().workspace.delete({ where: { id: session.workspace.id } });
    await db().user.delete({ where: { id: session.user.id } });
  }
});
