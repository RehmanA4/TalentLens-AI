import { apiSession, errorResponse, json, readJson } from "@/features/campaigns/http";
import { resourceId } from "@/features/resumes/http";
import { configSchema } from "@/features/interviews/model";
import { generateInterviewKit, listInterviewKits } from "@/features/interviews/service";

export const runtime = "nodejs";
export const maxDuration = 150;
type Context = { params: Promise<{ candidateId: string }> };
export async function GET(_request: Request, { params }: Context) {
  try {
    const { workspace } = await apiSession();
    return json(await listInterviewKits(workspace.id, resourceId((await params).candidateId)));
  } catch (error) { return errorResponse(error); }
}
export async function POST(request: Request, { params }: Context) {
  try {
    const { workspace, user } = await apiSession(true);
    return json(await generateInterviewKit({ workspaceId: workspace.id, actorId: user.id }, resourceId((await params).candidateId),
      await readJson(request, configSchema, 1200), request.signal), 201);
  } catch (error) { return errorResponse(error); }
}
