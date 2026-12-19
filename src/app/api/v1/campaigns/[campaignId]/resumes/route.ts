import { apiSession, campaignIdOf, errorResponse, json } from "@/features/campaigns/http";
import { acceptResume } from "@/features/resumes/intake";
import { blindView, getResume, listResumes } from "@/features/resumes/read-model";
import { uploadInput } from "@/features/resumes/http";

export const runtime = "nodejs";
export const maxDuration = 30;

type Context = { params: Promise<{ campaignId: string }> };

export async function GET(request: Request, { params }: Context) {
  try {
    const { workspace } = await apiSession();
    const id = campaignIdOf((await params).campaignId);
    return json({ items: await listResumes(workspace.id, id, blindView(workspace.blindMode, new URL(request.url).searchParams.get("blind"))) });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { workspace, user } = await apiSession(true);
    const id = campaignIdOf((await params).campaignId);
    const input = await uploadInput(request, workspace.id);
    const result = await acceptResume(workspace.id, user.id, id, input.batchId, input.name, input.media, input.bytes, undefined, input.localConsent);
    return json({ duplicate: result.duplicate, document: await getResume(workspace.id, result.id, workspace.blindMode) }, result.duplicate ? 200 : 201);
  } catch (error) { return errorResponse(error); }
}
