import { apiSession, errorResponse, json, readJson } from "@/features/campaigns/http";
import { resourceId } from "@/features/resumes/http";
import { candidateEvidence } from "@/features/evidence/read-model";
import { analyseEvidence, changeCandidateReview, reviewInput } from "@/features/evidence/service";

export const runtime = "nodejs";
export const maxDuration = 150;

type Context = { params: Promise<{ candidateId: string }> };

export async function GET(_request: Request, { params }: Context) {
  try {
    const { workspace } = await apiSession();
    return json(await candidateEvidence(workspace.id, resourceId((await params).candidateId)));
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { workspace, user } = await apiSession(true);
    const id = resourceId((await params).candidateId);
    await analyseEvidence(workspace.id, user.id, id, request.signal);
    return json(await candidateEvidence(workspace.id, id));
  } catch (error) { return errorResponse(error); }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const { workspace, user } = await apiSession(true);
    const id = resourceId((await params).candidateId);
    await changeCandidateReview(workspace.id, user.id, id, await readJson(request, reviewInput, 10_000));
    return json(await candidateEvidence(workspace.id, id));
  } catch (error) { return errorResponse(error); }
}
