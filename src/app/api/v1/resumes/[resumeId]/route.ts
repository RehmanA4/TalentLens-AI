import { apiSession, errorResponse, json } from "@/features/campaigns/http";
import { blindView, getResume, deleteRecord } from "@/features/resumes/read-model";
import { requireOwner, resourceId } from "@/features/resumes/http";

type Context = { params: Promise<{ resumeId: string }> };

export async function GET(request: Request, { params }: Context) {
  try {
    const { workspace } = await apiSession();
    return json(await getResume(workspace.id, resourceId((await params).resumeId), blindView(workspace.blindMode, new URL(request.url).searchParams.get("blind"))));
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const { workspace, user, role } = await apiSession(true);
    requireOwner(role);
    await deleteRecord(workspace.id, user.id, "resume", resourceId((await params).resumeId));
    return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
