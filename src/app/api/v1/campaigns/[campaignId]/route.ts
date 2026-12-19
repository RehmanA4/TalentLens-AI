import { campaignMutation, changeCampaign, deletionInput, CampaignError, ownCampaign } from "@/features/campaigns/data";
import { apiSession, campaignIdOf, errorResponse, json, readJson } from "@/features/campaigns/http";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(_request: Request, { params }: { params: Promise<{ campaignId: string }> }) {
  try {
    const { workspace } = await apiSession();
    const campaign = await ownCampaign(workspace.id, campaignIdOf((await params).campaignId));
    if (!campaign) throw new CampaignError("NOT_FOUND", 404, "Campaign unavailable.");
    const { id, title, company, department, location, employmentType, jobDescription, status, jdRevision, updatedAt } = campaign;
    const approvedJdRevision = campaign.requirementSets[0]?.jdRevision ?? null;
    return json({ id, title, company, department, location, employmentType, jobDescription, status, jdRevision,
      updatedAt: updatedAt.toISOString(), approvedJdRevision, readyForResumes: status === "ACTIVE" && approvedJdRevision === jdRevision });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ campaignId: string }> }) {
  try {
    const session = await apiSession(true);
    const id = campaignIdOf((await params).campaignId);
    const data = await readJson(request, campaignMutation, 96_000);
    await changeCampaign(session.workspace.id, session.user.id, id, data);
    return json({ id });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ campaignId: string }> }) {
  try {
    const session = await apiSession(true);
    if (session.role !== "OWNER") throw new CampaignError("ROLE_REQUIRED", 403, "Only a workspace owner can delete a campaign.");
    const id = campaignIdOf((await params).campaignId);
    const data = await readJson(request, deletionInput, 1024);
    await changeCampaign(session.workspace.id, session.user.id, id, { ...data, action: "delete" });
    return new Response(null, { status: 204, headers });
  } catch (error) {
    return errorResponse(error);
  }
}
