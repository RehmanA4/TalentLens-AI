import { apiSession, errorResponse, json } from "@/features/campaigns/http";
import { acceptResume, processResume, processingView } from "@/features/resumes/intake";
import { getResume, ownedResume } from "@/features/resumes/read-model";
import { resourceId, uploadInput } from "@/features/resumes/http";
import { CampaignError } from "@/features/campaigns/data";

export const runtime = "nodejs";
export const maxDuration = 150;

export async function POST(request: Request, { params }: { params: Promise<{ resumeId: string }> }) {
  try {
    const { workspace, user } = await apiSession(true);
    const id = resourceId((await params).resumeId);
    const existing = await ownedResume(workspace.id, id);
    const state = processingView(existing);
    if (state.retry === "upload") {
      const upload = await uploadInput(request, workspace.id);
      await acceptResume(workspace.id, user.id, existing.campaignId, upload.batchId, upload.name, upload.media, upload.bytes, id);
    } else if (state.retry === "process" || state.status === "QUEUED") {
      await processResume(workspace.id, user.id, id, request.signal);
    } else if (state.status !== "COMPLETED") {
      throw new CampaignError("RETRY_UNAVAILABLE", 409, "This resume cannot be retried in its current state.");
    }
    return json(await getResume(workspace.id, id, workspace.blindMode));
  } catch (error) { return errorResponse(error); }
}
