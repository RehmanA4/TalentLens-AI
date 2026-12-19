"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireWorkspace, trustedMutation } from "@/lib/auth/session";
import { CampaignLimit, campaignInput, createCampaign, approveRequirements } from "./data";

export async function saveCampaign(_previous: string, form: FormData) {
  if (!(await trustedMutation())) return "Reload the page and try again.";
  const session = await requireWorkspace();
  const parsed = campaignInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return "Check the form and include at least 20 characters in the job description.";
  let id: string;
  try {
    const campaign = await createCampaign(session.workspace.id, session.user.id, parsed.data);
    id = campaign.id;
  } catch (error) {
    return error instanceof CampaignLimit ? "This workspace has reached its 10 active campaign limit." : "The campaign could not be saved. Try again.";
  }
  redirect(`/campaigns/${id}?created=1`);
}

export async function approveCampaignRequirements(campaignId: string, _previous: string, form: FormData) {
  if (!(await trustedMutation())) return "Reload the page and try again.";
  const session = await requireWorkspace();
  if (!z.uuid().safeParse(campaignId).success) return "Campaign unavailable.";
  const input = z.object({
    required: z.string().max(5000),
    preferred: z.string().max(5000),
  }).safeParse({ required: form.get("required"), preferred: form.get("preferred") });
  if (!input.success) return "Keep each group under 5,000 characters.";
  const entries = [
    ...input.data.required.split("\n").map((description) => ({ description: description.trim(), priority: "REQUIRED" as const })),
    ...input.data.preferred.split("\n").map((description) => ({ description: description.trim(), priority: "PREFERRED" as const })),
  ].filter(({ description }) => description).map((entry) => ({ ...entry, category: "Qualification" }));
  if (!entries.some(({ priority }) => priority === "REQUIRED") ||
    entries.length > 12 || entries.some(({ description }) => description.length > 500)) {
    return "Enter at least one required criterion and at most 12 criteria total, each 500 characters or fewer.";
  }
  try {
    if (!(await approveRequirements(session.workspace.id, session.user.id, campaignId, entries))) return "This campaign already has approved requirements or is unavailable.";
  } catch {
    return "Requirements could not be saved. Try again.";
  }
  revalidatePath(`/campaigns/${campaignId}`);
  return "";
}
