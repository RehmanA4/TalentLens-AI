import { z } from "zod";
import { currentSession } from "@/lib/auth/session";
import { ownCampaign } from "@/features/campaigns/data";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(_request: Request, { params }: { params: Promise<{ campaignId: string }> }) {
  const session = await currentSession();
  if (!session) return Response.json({ error: { code: "AUTH_REQUIRED" } }, { status: 401, headers });
  const { campaignId } = await params;
  const campaign = z.uuid().safeParse(campaignId).success ? await ownCampaign(session.workspace.id, campaignId) : null;
  if (!campaign) return Response.json({ error: { code: "NOT_FOUND" } }, { status: 404, headers });
  const { title, company, department, location, employmentType, jobDescription, status, jdRevision } = campaign;
  return Response.json({ data: { id: campaign.id, title, company, department, location, employmentType, jobDescription, status, jdRevision } }, { headers });
}
