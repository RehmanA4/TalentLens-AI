"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireWorkspace, trustedMutation } from "@/lib/auth/session";
import { CampaignError, CampaignLimit, campaignInput, createCampaign } from "./data";
import { changeRequirements, reviewCommand } from "./requirement-review";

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

export async function reviewRequirement(campaignId: string, command: unknown) {
  if (!(await trustedMutation())) return { error: "Reload the page and try again." };
  const session = await requireWorkspace();
  if (!z.uuid().safeParse(campaignId).success) return { error: "Campaign unavailable." };
  const input = reviewCommand.safeParse(command);
  if (!input.success) return { error: "Enter a valid title, description, category, and priority." };
  try {
    await changeRequirements(session.workspace.id, session.user.id, campaignId, input.data);
  } catch (error) {
    return { error: error instanceof CampaignError ? error.message : "Requirements could not be saved. Try again." };
  }
  revalidatePath(`/campaigns/${campaignId}`);
  revalidatePath("/dashboard");
  return { error: null };
}
