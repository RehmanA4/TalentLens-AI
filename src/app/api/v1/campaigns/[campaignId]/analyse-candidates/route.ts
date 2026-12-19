import { apiSession, campaignIdOf, errorResponse, json, readJson } from "@/features/campaigns/http";
import { batchInput, prepareEvidenceBatch } from "@/features/evidence/service";

export async function POST(request: Request, { params }: { params: Promise<{ campaignId: string }> }) {
  try {
    const { workspace } = await apiSession(true);
    const { candidateIds } = await readJson(request, batchInput, 6000);
    return json(await prepareEvidenceBatch(workspace.id, campaignIdOf((await params).campaignId), candidateIds));
  } catch (error) { return errorResponse(error); }
}
