import { apiSession, errorResponse, json, readJson } from "@/features/campaigns/http";
import { resourceId } from "@/features/resumes/http";
import { kitEditSchema } from "@/features/interviews/model";
import { getInterviewKit, updateInterviewKit } from "@/features/interviews/service";

type Context = { params: Promise<{ kitId: string }> };
export async function GET(_request: Request, { params }: Context) {
  try {
    const { workspace } = await apiSession();
    return json(await getInterviewKit(workspace.id, resourceId((await params).kitId)));
  } catch (error) { return errorResponse(error); }
}
export async function PATCH(request: Request, { params }: Context) {
  try {
    const { workspace, user } = await apiSession(true);
    return json(await updateInterviewKit({ workspaceId: workspace.id, actorId: user.id }, resourceId((await params).kitId),
      await readJson(request, kitEditSchema, 160_000)));
  } catch (error) { return errorResponse(error); }
}
