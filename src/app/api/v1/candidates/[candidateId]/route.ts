import { apiSession, errorResponse, json } from "@/features/campaigns/http";
import { blindView, deleteRecord, getCandidate } from "@/features/resumes/read-model";
import { resourceId, requireOwner } from "@/features/resumes/http";

type Context = { params: Promise<{ candidateId: string }> };

export async function GET(request: Request, { params }: Context) {
  try {
    const { workspace } = await apiSession();
    return json(await getCandidate(workspace.id, resourceId((await params).candidateId), blindView(workspace.blindMode, new URL(request.url).searchParams.get("blind"))));
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const { workspace, user, role } = await apiSession(true);
    requireOwner(role);
    await deleteRecord(workspace.id, user.id, "candidate", resourceId((await params).candidateId));
    return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
