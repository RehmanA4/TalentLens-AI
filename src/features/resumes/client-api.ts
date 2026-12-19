export type ResumeRow = {
  id: string; candidateId: string; campaignId: string; filename: string; format: string; fileSize: number;
  status: string; error: string | null; retry: "upload" | "process" | null; createdAt: string;
};

export const statuses: Record<string, string> = {
  QUEUED: "Text extracted · awaiting qualifications", PROCESSING: "Processing",
  EXTRACTING_TEXT: "Extracting document text", EXTRACTING_QUALIFICATIONS: "Extracting qualifications",
  COMPLETED: "Completed", FAILED: "Failed", REQUIRES_ATTENTION: "Needs attention",
};

const errors: Record<string, string> = {
  OCR_REQUIRED: "The PDF has insufficient text. Upload a text-based version or apply OCR first.",
  PASSWORD_REQUIRED: "Unlock the PDF and upload the unlocked version.", EMPTY_DOCUMENT: "The document contains no readable qualification text.",
  UNSUPPORTED_DOCUMENT: "This document contains an unsupported archive structure or active content.",
  MALFORMED_DOCUMENT: "The document is corrupted or could not be parsed. Export a clean copy and upload it.",
  SOURCE_TOO_LONG: "The extracted text exceeds the configured limit. Shorten the document and upload it again.",
  PAGE_LIMIT: "PDFs may contain up to 30 pages.", ARCHIVE_LIMIT: "The archive exceeds its expansion or entry limit.",
  FIXTURE_UNAVAILABLE: "Synthetic qualification analysis is available only for the supplied sample resumes.",
  LIVE_SYNTHETIC_ONLY: "Live provider rehearsal accepts only the supplied synthetic documents.",
  FIXTURE_SOURCE_CHANGED: "The sample text did not match its expected source evidence.",
  NO_QUALIFICATIONS: "No verifiable qualifications were extracted. Inspect the source and retry when appropriate.",
  PARSE_TIMEOUT: "Document parsing timed out. Retry with the same file.",
  INTERRUPTED: "The attempt was interrupted. You can retry this document.",
  APPROVAL_REQUIRED: "Approve the current job description requirements before retrying.",
  APPROVAL_CHANGED: "Campaign approval changed during processing. Review the current requirements before retrying.",
  CONFIG_MISSING: "The live provider requires its API key and model configuration.",
  PROVIDER_AUTH: "The provider rejected authentication. Check its credentials.",
  PROVIDER_MODEL: "The configured model could not be found.",
  PROVIDER_UNAVAILABLE: "The provider is unavailable. Try again later.",
  PROVIDER_RATE_LIMIT: "The provider is rate-limiting requests. Wait before retrying.",
  INVALID_OUTPUT: "The provider returned invalid structured output.",
  TIMEOUT: "The provider request timed out.",
  RATE_LIMIT: "The processing limit was reached. Wait before retrying.",
  CANCELLED: "The attempt was cancelled.",
};
export function resumeMessage(code: string) {
  return errors[code] ?? "Processing could not finish. Retry if available.";
}

export class ApiFailure extends Error {
  constructor(readonly code: string, message: string) { super(message); }
}

export async function callApi<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new ApiFailure(body?.error?.code ?? "REQUEST_FAILED", body?.error?.message ?? "The request could not be completed.");
  return body.data as T;
}

export function fileRequest(file: File, batch: string, localConsent = false): RequestInit {
  return { method: "POST", body: file, headers: {
    "Content-Type": file.type || "application/octet-stream",
    ...(localConsent ? { "X-Resume-Synthetic": "1" } : {}),
    "X-Resume-Batch": batch, "X-Resume-Filename": encodeURIComponent(file.name),
  } };
}

export async function waitForSlot<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await run(); }
    catch (error) {
      if (!(error instanceof ApiFailure) || error.code !== "PROCESSING_BUSY" || attempt === 4) throw error;
      await new Promise((resolve) => setTimeout(resolve, 900));
    }
  }
}
