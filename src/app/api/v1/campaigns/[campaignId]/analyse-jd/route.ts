import { z } from "zod";
import { analyseCampaign } from "@/features/campaigns/jd-analysis";
import { apiSession, campaignIdOf, errorResponse, json, readJson } from "@/features/campaigns/http";

export const maxDuration = 150;

export async function POST(request: Request, { params }: { params: Promise<{ campaignId: string }> }) {
  try {
    const session = await apiSession(true);
    const id = campaignIdOf((await params).campaignId);
    const input = await readJson(request, z.strictObject({ jdRevision: z.number().int().positive() }), 512);
    return json(await analyseCampaign(session.workspace.id, session.user.id, id, input.jdRevision, request.signal), 201);
  } catch (error) {
    return errorResponse(error);
  }
}
