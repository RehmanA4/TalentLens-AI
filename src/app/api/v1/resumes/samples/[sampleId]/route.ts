import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { apiSession, errorResponse } from "@/features/campaigns/http";
import { CampaignError } from "@/features/campaigns/data";
import { sampleResumes } from "@/features/resumes/demo";
import { mime } from "@/features/resumes/files";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ sampleId: string }> }) {
  try {
    await apiSession();
    const id = (await params).sampleId;
    const sample = sampleResumes.find((item) => item.id === id);
    if (!sample) throw new CampaignError("NOT_FOUND", 404, "Synthetic sample unavailable.");
    const body = new Uint8Array(await readFile(join(process.cwd(), "fixtures", "resumes", sample.filename)));
    return new Response(body, { headers: {
      "Content-Type": sample.filename.endsWith(".pdf") ? mime.pdf : mime.docx,
      "Content-Disposition": `attachment; filename="${sample.filename}"`, "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) { return errorResponse(error); }
}
