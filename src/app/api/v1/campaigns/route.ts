import { currentSession, trustedMutation } from "@/lib/auth/session";
import { CampaignLimit, campaignInput, campaignList, createCampaign } from "@/features/campaigns/data";

const headers = { "Cache-Control": "private, no-store" };

function error(code: string, status: number) {
  return Response.json({ error: { code } }, { status, headers });
}

export async function GET() {
  const session = await currentSession();
  if (!session) return error("AUTH_REQUIRED", 401);
  return Response.json({ data: { items: await campaignList(session.workspace.id) } }, { headers });
}

export async function POST(request: Request) {
  if (!(await trustedMutation())) return error("ORIGIN_REQUIRED", 403);
  const session = await currentSession();
  if (!session) return error("AUTH_REQUIRED", 401);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return error("UNSUPPORTED_MEDIA_TYPE", 415);
  const reader = request.body?.getReader();
  if (!reader) return error("INVALID_REQUEST", 422);
  let size = 0;
  let body = "";
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 96_000) {
        await reader.cancel();
        return error("REQUEST_TOO_LARGE", 413);
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
  } catch {
    return error("INVALID_REQUEST", 422);
  }
  let payload: unknown;
  try { payload = JSON.parse(body + decoder.decode()); }
  catch { return error("INVALID_REQUEST", 422); }
  const input = campaignInput.strict().safeParse(payload);
  if (!input.success) return error("INVALID_REQUEST", 422);
  try {
    const campaign = await createCampaign(session.workspace.id, session.user.id, input.data);
    return Response.json({ data: { id: campaign.id } }, { status: 201, headers });
  } catch (cause) {
    return cause instanceof CampaignLimit ? error("CAMPAIGN_LIMIT", 409) : error("INTERNAL_ERROR", 500);
  }
}
