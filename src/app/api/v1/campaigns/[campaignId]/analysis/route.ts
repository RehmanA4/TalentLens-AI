import { db } from "@/lib/db/client";
import { campaignKey, CampaignError } from "@/features/campaigns/data";
import { analysisSnapshot } from "@/features/campaigns/jd-analysis";
import { apiSession, campaignIdOf, errorResponse, json } from "@/features/campaigns/http";

export async function GET(_request: Request, { params }: { params: Promise<{ campaignId: string }> }) {
  try {
    const { workspace } = await apiSession();
    const id = campaignIdOf((await params).campaignId);
    const campaign = await db().hiringCampaign.findUnique({ where: campaignKey(workspace.id, id), select: { jdRevision: true } });
    if (!campaign) throw new CampaignError("NOT_FOUND", 404, "Campaign unavailable.");
    return json(await analysisSnapshot(workspace.id, id, campaign.jdRevision));
  } catch (error) {
    return errorResponse(error);
  }
}
