import { apiSession, errorResponse, json, readJson } from "@/features/campaigns/http";
import { draftInput } from "@/features/agent/model";
import { planAgentRun } from "@/features/agent/service";

export const maxDuration = 150;
export async function POST(request: Request) {
  try {
    const { workspace, user } = await apiSession(true);
    return json(await planAgentRun({ workspaceId: workspace.id, actorId: user.id },
      await readJson(request, draftInput, 12_000), request.signal), 201);
  } catch (error) { return errorResponse(error); }
}
