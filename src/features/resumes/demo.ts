import "server-only";
import manifest from "../../../fixtures/resumes/manifest.json";
import { qualificationSchema, type EvidenceBlock } from "./qualification-schema";
import { findExcerpt } from "@/features/campaigns/jd-schema";
import { ResumeFailure } from "./parser";

export const sampleResumes = manifest;

export function approvedSample(checksum: string) {
  return sampleResumes.find((sample) => sample.checksum === checksum);
}

export function syntheticExtraction(checksum: string, sources: EvidenceBlock[]) {
  const sample = approvedSample(checksum);
  if (!sample) throw new ResumeFailure("FIXTURE_UNAVAILABLE");
  function lookup(excerpt: string) {
    const source = sources.find((block) => findExcerpt(block.text, excerpt));
    if (!source) throw new ResumeFailure("FIXTURE_SOURCE_CHANGED");
    return source.ordinal;
  }
  return qualificationSchema.parse({
    summary: { excerpt: sample.summary, source: lookup(sample.summary) },
    entries: sample.facts.map(({ category, title, excerpt }) => ({
      category, title, excerpt, description: excerpt, source: lookup(excerpt),
      verification: /unclear|unconfirmed/.test(excerpt) ? "REQUIRES_VERIFICATION" : "DOCUMENTED",
      details: {
        organization: category === "WORK" ? excerpt.match(/\bat ([^,]+),/)?.[1] ?? null : null,
        startDate: category === "WORK" ? excerpt.match(/\b(20\d{2})-/)?.[1] ?? null : null,
        endDate: category === "WORK" && !excerpt.includes("unconfirmed") ? excerpt.match(/-(20\d{2})\b/)?.[1] ?? null : null,
        issuer: category === "CERTIFICATION" ? "AWS" : null, issueDate: category === "CERTIFICATION" ? "2024" : null,
        expiryDate: null, skillCategory: null,
        technologies: category === "PROJECT" ? ["TypeScript", "SQL", "PostgreSQL", "Python", "Kubernetes", "Terraform"].filter((term) => findExcerpt(excerpt, term)) : [],
        responsibilities: [], achievements: [],
      },
    })),
    gaps: sample.gaps,
  });
}
