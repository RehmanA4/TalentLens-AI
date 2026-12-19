import "server-only";
import { currentSession, trustedMutation } from "@/lib/auth/session";
import { z } from "zod";
import { CampaignError } from "./data";
import { AnalysisError } from "@/lib/ai/errors";

const headers = { "Cache-Control": "private, no-store" };

export function json(data: unknown, status = 200) {
  return Response.json({ data }, { status, headers });
}

export function errorResponse(cause: unknown) {
  if (cause instanceof CampaignError) return Response.json({ error: { code: cause.code, message: cause.message } }, { status: cause.status, headers });
  if (cause instanceof AnalysisError) {
    const status = { CONFIG_MISSING: 503, FIXTURE_UNAVAILABLE: 422, PROVIDER_UNAVAILABLE: 503,
      PROVIDER_AUTH: 502, PROVIDER_MODEL: 502, PROVIDER_REQUEST: 502, PROVIDER_RATE_LIMIT: 429, TIMEOUT: 504,
      CANCELLED: 409, INVALID_OUTPUT: 502 }[cause.code];
    return Response.json({ error: { code: cause.code, message: cause.message } }, { status, headers });
  }
  return Response.json({ error: { code: "INTERNAL_ERROR", message: "The operation could not be completed. Try again." } }, { status: 500, headers });
}

export async function apiSession(mutation = false) {
  const session = await currentSession();
  if (!session) throw new CampaignError("AUTH_REQUIRED", 401, "Sign in to continue.");
  if (mutation && !(await trustedMutation())) throw new CampaignError("ORIGIN_REQUIRED", 403, "Reload the page and try again.");
  return session;
}

export function campaignIdOf(value: string) {
  if (!z.uuid().safeParse(value).success) throw new CampaignError("NOT_FOUND", 404, "Campaign unavailable.");
  return value;
}

export async function readJson<T>(request: Request, schema: z.ZodType<T>, maxBytes: number) {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    throw new CampaignError("UNSUPPORTED_MEDIA_TYPE", 415, "Send a JSON request.");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new CampaignError("INVALID_REQUEST", 422, "A JSON body is required.");
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  let payload: unknown;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new CampaignError("REQUEST_TOO_LARGE", 413, "The request is too large.");
      }
      text += decoder.decode(value, { stream: true });
    }
    payload = JSON.parse(text + decoder.decode());
  } catch (error) {
    if (error instanceof CampaignError) throw error;
    throw new CampaignError("INVALID_REQUEST", 422, "The JSON request is invalid.");
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) throw new CampaignError("INVALID_REQUEST", 422, "Check the supplied fields and try again.");
  return parsed.data;
}
