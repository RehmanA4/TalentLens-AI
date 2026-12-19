import { CampaignError, CampaignLimit, campaignInput, campaignList, createCampaign } from "@/features/campaigns/data";
import { apiSession, errorResponse, json, readJson } from "@/features/campaigns/http";

export async function GET() {
  try {
    const { workspace } = await apiSession();
    return json({ items: await campaignList(workspace.id) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await apiSession(true);
    const input = await readJson(request, campaignInput.strict(), 96_000);
    const campaign = await createCampaign(session.workspace.id, session.user.id, input);
    return json({ id: campaign.id }, 201);
  } catch (error) {
    return errorResponse(error instanceof CampaignLimit
      ? new CampaignError("CAMPAIGN_LIMIT", 409, "This workspace has reached its campaign limit.")
      : error);
  }
}
