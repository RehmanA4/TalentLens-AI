import "server-only";
import { z } from "zod";
import { CampaignError } from "@/features/campaigns/data";
import { allowAttempt } from "@/lib/auth/store";
import { readFileBody, resumeLimits } from "./files";

export function resourceId(value: string) {
  if (!z.uuid().safeParse(value).success) throw new CampaignError("NOT_FOUND", 404, "Record unavailable.");
  return value;
}

export function requireOwner(role: string) {
  if (role !== "OWNER") throw new CampaignError("ROLE_REQUIRED", 403, "Only workspace owners can delete candidate records.");
}

export async function uploadInput(request: Request, workspaceId: string) {
  if (!(await allowAttempt("resume-upload", workspaceId, 10 * 60_000, 50))) {
    throw new CampaignError("RATE_LIMIT", 429, "The workspace upload limit was reached. Try again later.");
  }
  const batchId = request.headers.get("x-resume-batch");
  if (!z.uuid().safeParse(batchId).success) throw new CampaignError("INVALID_BATCH", 422, "A valid batch identifier is required.");
  const encoded = request.headers.get("x-resume-filename");
  if (!encoded || encoded.length > 1100) throw new CampaignError("INVALID_FILENAME", 422, "Provide a file name.");
  let name: string;
  try { name = decodeURIComponent(encoded); }
  catch { throw new CampaignError("INVALID_FILENAME", 422, "The file name could not be decoded."); }
  const media = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "application/octet-stream";
  return { batchId: batchId!, name, media, localConsent: request.headers.get("x-resume-synthetic") === "1", bytes: await readFileBody(request, resumeLimits().fileBytes) };
}
