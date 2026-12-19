import { apiSession, errorResponse, json, readJson } from "@/features/campaigns/http";
import { resourceId } from "@/features/resumes/http";
import { saveSchema } from "@/features/job-postings/model";
import { savePosting } from "@/features/job-postings/service";

export async function PATCH(request: Request, { params }: { params: Promise<{ postingId: string }> }) {
  try {
    const { workspace, user } = await apiSession(true);
    const id = resourceId((await params).postingId);
    return json(await savePosting(workspace.id, user.id, id, await readJson(request, saveSchema, 100_000)));
  } catch (error) { return errorResponse(error); }
}
