import { apiSession, errorResponse, json, readJson } from "@/features/campaigns/http";
import { resourceId } from "@/features/resumes/http";
import { commandInput } from "@/features/agent/model";
import { commandAgentRun, getAgentRun } from "@/features/agent/service";

export const maxDuration = 150;
type Context = { params: Promise<{ runId: string }> };
export async function GET(_request: Request, { params }: Context) {
  try {
    const { workspace } = await apiSession();
    return json(await getAgentRun(workspace.id, resourceId((await params).runId)));
  } catch (error) { return errorResponse(error); }
}
export async function PATCH(request: Request, { params }: Context) {
  try {
    const { workspace, user } = await apiSession(true);
    return json(await commandAgentRun({ workspaceId: workspace.id, actorId: user.id }, resourceId((await params).runId),
      await readJson(request, commandInput, 1200), request.signal));
  } catch (error) { return errorResponse(error); }
}
