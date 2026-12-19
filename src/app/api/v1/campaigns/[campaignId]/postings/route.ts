import { apiSession, campaignIdOf, errorResponse, json, readJson } from "@/features/campaigns/http";
import { draftSchema } from "@/features/job-postings/model";
import { generatePosting } from "@/features/job-postings/service";

export const runtime = "nodejs";
export const maxDuration = 150;

export async function POST(request: Request, { params }: { params: Promise<{ campaignId: string }> }) {
  try {
    const { workspace, user } = await apiSession(true);
    const campaignId = campaignIdOf((await params).campaignId);
    const config = await readJson(request, draftSchema, 12_000);
    return json(await generatePosting(workspace.id, user.id, campaignId, config, request.signal), 201);
  } catch (error) { return errorResponse(error); }
}
