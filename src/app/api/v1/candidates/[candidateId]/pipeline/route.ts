import { apiSession, errorResponse, json, readJson } from "@/features/campaigns/http";
import { resourceId } from "@/features/resumes/http";
import { feedbackSchema, pipelineInput } from "@/features/interviews/pipeline-model";
import { recordInterviewFeedback, updateCandidateStage } from "@/features/interviews/pipeline-service";

type Context = { params: Promise<{ candidateId: string }> };
export async function PATCH(request: Request, { params }: Context) {
  try {
    const { user, workspace } = await apiSession(true);
    return json(await updateCandidateStage({ workspaceId: workspace.id, actorId: user.id }, resourceId((await params).candidateId),
      await readJson(request, pipelineInput, 12_000)));
  } catch (error) { return errorResponse(error); }
}
export async function POST(request: Request, { params }: Context) {
  try {
    const { user, workspace } = await apiSession(true);
    return json(await recordInterviewFeedback({ workspaceId: workspace.id, actorId: user.id }, resourceId((await params).candidateId),
      await readJson(request, feedbackSchema, 90_000)), 201);
  } catch (error) { return errorResponse(error); }
}
