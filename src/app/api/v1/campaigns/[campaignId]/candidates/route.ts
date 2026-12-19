import { apiSession, campaignIdOf, errorResponse, json } from "@/features/campaigns/http";
import { candidateFilter, blindView, listCandidates } from "@/features/resumes/read-model";
import { CampaignError } from "@/features/campaigns/data";
import { db } from "@/lib/db/client";

export async function GET(request: Request, { params }: { params: Promise<{ campaignId: string }> }) {
  try {
    const { workspace } = await apiSession();
    const campaignId = campaignIdOf((await params).campaignId);
    if (!(await db().hiringCampaign.findFirst({ where: { workspaceId: workspace.id, id: campaignId }, select: { id: true } }))) {
      throw new CampaignError("NOT_FOUND", 404, "Campaign unavailable.");
    }
    const query = new URL(request.url).searchParams;
    const result = candidateFilter.safeParse({ ...Object.fromEntries(query), campaignId });
    if (!result.success) throw new CampaignError("INVALID_FILTER", 422, "Use a valid candidate filter.");
    return json(await listCandidates(workspace.id, result.data, blindView(workspace.blindMode, query.get("blind"))));
  } catch (error) { return errorResponse(error); }
}
