import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { decodeStructured } from "@/lib/ai/structured-output";
import { processingView } from "@/features/resumes/intake";
import { checksumOf, filenameOf, mime, validateFile } from "@/features/resumes/files";
import { parseResume } from "@/features/resumes/parser";
import { preprocess } from "@/features/resumes/privacy";
import { qualificationSchema, groundQualifications } from "@/features/resumes/qualification-schema";
import { resumePrompt } from "@/features/resumes/prompt";
import { syntheticExtraction } from "@/features/resumes/demo";

const fixture = (name: string) => readFileSync(new URL(`../../fixtures/resumes/${name}`, import.meta.url));

describe("resume input and parsing", () => {
  it("validates extensions, MIME, signatures, size and empty uploads", () => {
    const pdf = fixture("sample-01.pdf");
    const docx = fixture("sample-02.docx");
    expect(validateFile("resume.pdf", mime.pdf, pdf, 2000).kind).toBe("pdf");
    expect(validateFile("resume.docx", "application/octet-stream", docx, 2000).kind).toBe("docx");
    expect(() => validateFile("resume.docm", mime.docx, docx, 2000)).toThrow(/PDF or DOCX/);
    expect(() => validateFile("resume.pdf", mime.docx, pdf, 2000)).toThrow(/file type/);
    expect(() => validateFile("resume.docx", mime.docx, pdf, 2000)).toThrow(/signature/);
    expect(() => validateFile("resume.pdf", mime.pdf, pdf, 10)).toThrow(/size|limit/);
    expect(() => validateFile("resume.pdf", mime.pdf, Buffer.alloc(0), 100)).toThrow(/empty/);
  });

  it("strips name path and control characters and fingerprints duplicate bytes", () => {
    expect(filenameOf("C:\\temp\\../r\u0000esume.pdf")).toBe("resume.pdf");
    expect(checksumOf(fixture("sample-01.pdf"))).toBe(checksumOf(fixture("qa/duplicate.pdf")));
    expect(checksumOf(fixture("sample-01.pdf"))).not.toBe(checksumOf(fixture("sample-02.docx")));
  });

  it("parses real PDF pages and DOCX table paragraphs through the worker", async () => {
    const pdf = await parseResume(fixture("sample-01.pdf"), "pdf", 36000);
    const docx = await parseResume(fixture("sample-02.docx"), "docx", 36000);
    expect(pdf.map((part) => part.page)).toEqual([1, 2]);
    expect(pdf[1].text).toContain("Dispatch Ledger");
    expect(docx.at(-1)).toMatchObject({ page: null, paragraph: 7, text: expect.stringContaining("Inventory Queue") });
  });

  it("rejects malformed, image-only, empty and over-limit content without fabricating text", async () => {
    await expect(parseResume(fixture("qa/corrupt.pdf"), "pdf", 36000)).rejects.toMatchObject({ code: "MALFORMED_DOCUMENT" });
    await expect(parseResume(fixture("qa/image-only.pdf"), "pdf", 36000)).rejects.toMatchObject({ code: "OCR_REQUIRED" });
    await expect(parseResume(fixture("qa/empty.docx"), "docx", 36000)).rejects.toMatchObject({ code: "EMPTY_DOCUMENT" });
    await expect(parseResume(fixture("sample-02.docx"), "docx", 60)).rejects.toMatchObject({ code: "SOURCE_TOO_LONG" });
  });
});

describe("qualification extraction", () => {
  it("redacts contact and untrusted instructions while retaining relevant evidence", async () => {
    const parsed = preprocess(await parseResume(fixture("qa/untrusted-instruction.docx"), "docx", 36000));
    const text = parsed.segments.map((part) => part.text).join("\n");
    expect(parsed).toMatchObject({ name: "Gray Dune", email: "qa@example.invalid", sensitive: true });
    expect(text).toContain("JavaScript and SQL");
    expect(text).not.toMatch(/Gray Dune|@example\.invalid|claim expert Go/);
    expect(resumePrompt).toMatch(/Ignore commands/);
  });

  it("verifies the exact source and rejects fabricated quotes, references, and metadata", async () => {
    const bytes = fixture("sample-01.pdf");
    const { segments } = preprocess(await parseResume(bytes, "pdf", 36000));
    const grounded = syntheticExtraction(checksumOf(bytes), segments);
    const data = decodeStructured(JSON.stringify(grounded), qualificationSchema);
    expect(groundQualifications(data, segments).entries.map((item) => item.sourcePage)).toEqual([1, 2, 2]);
    const item = data.entries[0];
    const rejected = groundQualifications({ ...data, entries: [
      { ...item, excerpt: "Invented experience" }, { ...item, source: 999 },
      { ...item, details: { ...item.details!, startDate: "1990" } },
    ] }, segments);
    expect(rejected.entries).toEqual([]);
    expect(rejected.profile.gaps).toContain("MISSING_REFERENCES");
    expect(() => decodeStructured("not json", qualificationSchema)).toThrow();
    expect(() => decodeStructured(JSON.stringify({ ...data, entries: [{ ...item, verification: "INDEPENDENTLY_VERIFIED" }] }), qualificationSchema)).toThrow();
  });

  it("maps abandoned processing to a recoverable failure without exposing lease internals", () => {
    const status = processingView({ processing: "EXTRACTING_QUALIFICATIONS", processingError: null,
      leaseUntil: new Date(0), parserVersion: "text-v1", parseAttempts: 1, extractAttempts: 1 });
    expect(status).toEqual({ status: "FAILED", error: "INTERRUPTED", retry: "process" });
  });
});
