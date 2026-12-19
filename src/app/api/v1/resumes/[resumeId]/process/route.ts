import { apiSession, errorResponse, json } from "@/features/campaigns/http";
import { processResume } from "@/features/resumes/intake";
import { getResume } from "@/features/resumes/read-model";
import { resourceId } from "@/features/resumes/http";

export const runtime = "nodejs";
export const maxDuration = 150;

export async function POST(request: Request, { params }: { params: Promise<{ resumeId: string }> }) {
  try {
    const { workspace, user } = await apiSession(true);
    const id = resourceId((await params).resumeId);
    await processResume(workspace.id, user.id, id, request.signal);
    return json(await getResume(workspace.id, id, workspace.blindMode));
  } catch (error) { return errorResponse(error); }
}
