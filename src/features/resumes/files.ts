import { createHash } from "node:crypto";
import { CampaignError } from "@/features/campaigns/data";
import { readEnv } from "@/lib/env";

export const mime = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" } as const;
export type FileKind = keyof typeof mime;

export function customSyntheticAllowed(env = readEnv()) {
  return env.APP_DATA_MODE === "synthetic_rehearsal" && env.ALLOW_CUSTOM_SYNTHETIC_RESUMES;
}

export function resumeLimits(env = readEnv()) {
  return {
    files: env.RESUME_MAX_FILES, fileBytes: Math.min(env.RESUME_MAX_FILE_MIB, process.env.VERCEL === "1" ? 4 : 10) * 1024 ** 2,
    batchBytes: env.RESUME_MAX_BATCH_MIB * 1024 ** 2, concurrent: env.RESUME_MAX_CONCURRENT, textChars: env.RESUME_MAX_TEXT_CHARS,
  };
}
export type ResumeLimits = ReturnType<typeof resumeLimits>;

export function filenameOf(input: string) {
  return input.normalize("NFKC").split(/[/\\]+/).at(-1)?.replace(/[\p{Cc}\p{Cf}<>:"|?*]/gu, "").trim() ?? "";
}

export function checksumOf(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function validateFile(name: string, media: string, bytes: Buffer, maxBytes: number) {
  const filename = filenameOf(name);
  if (filename.length > 160) throw new CampaignError("INVALID_FILENAME", 422, "Use a filename of 160 characters or fewer.");
  const extension = filename.split(".").at(-1)?.toLowerCase();
  if (extension !== "pdf" && extension !== "docx") throw new CampaignError("UNSUPPORTED_FILE", 415, "Select a PDF or DOCX document.");
  if (media !== mime[extension] && media !== "application/octet-stream") {
    throw new CampaignError("UNSUPPORTED_MEDIA_TYPE", 415, "The file type does not match its extension.");
  }
  if (bytes.length === 0) throw new CampaignError("EMPTY_FILE", 422, "The selected file is empty.");
  if (bytes.length > maxBytes) throw new CampaignError("UPLOAD_TOO_LARGE", 413, "This file exceeds the workspace upload limit.");
  const signature = extension === "pdf" ? bytes.subarray(0, 5).equals(Buffer.from("%PDF-")) :
    bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  if (!signature) throw new CampaignError("INVALID_SIGNATURE", 422, "The document signature does not match the selected format.");
  return { filename, kind: extension as FileKind, media: mime[extension], checksum: checksumOf(bytes) };
}

export async function readFileBody(request: Request, maxBytes: number) {
  const length = request.headers.get("content-length");
  if (length && Number(length) > maxBytes) throw new CampaignError("UPLOAD_TOO_LARGE", 413, "This file exceeds the workspace upload limit.");
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new CampaignError("UPLOAD_TOO_LARGE", 413, "This file exceeds the workspace upload limit.");
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof CampaignError) throw error;
    throw new CampaignError("UPLOAD_INTERRUPTED", 422, "The upload was interrupted. Select the file and try again.");
  }
  return Buffer.concat(chunks, size);
}
