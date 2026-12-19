import { z } from "zod";
import { findExcerpt, protectedCriterion } from "@/features/campaigns/jd-schema";

export const sectionLabels = { SKILL: "Technical skills", WORK: "Work experience", PROJECT: "Projects", CERTIFICATION: "Certifications", EDUCATION: "Education" } as const;
export const gapLabels = {
  AMBIGUOUS_DATES: "Some dates are incomplete or ambiguous.",
  UNCLEAR_RESPONSIBILITIES: "Some responsibilities or individual contributions are unclear.",
  UNVERIFIED_CLAIMS: "Some claims need recruiter verification.",
  MISSING_REFERENCES: "Some extracted claims lacked verifiable source evidence and were omitted.",
  LIMITED_TEXT: "The document provides limited extractable qualification detail.",
} as const;

const label = z.string().trim().min(1).max(160);
const evidence = z.strictObject({ source: z.number().int().positive(), excerpt: z.string().trim().min(1).max(1000) });
const details = z.strictObject({
  organization: label.nullable(), startDate: label.nullable(), endDate: label.nullable(),
  issuer: label.nullable(), issueDate: label.nullable(), expiryDate: label.nullable(),
  skillCategory: label.nullable(), technologies: z.array(label).max(12),
  responsibilities: z.array(label).max(5), achievements: z.array(label).max(5),
});

const gap = z.enum(["AMBIGUOUS_DATES", "UNCLEAR_RESPONSIBILITIES", "UNVERIFIED_CLAIMS", "MISSING_REFERENCES", "LIMITED_TEXT"]);
export const profileSchema = z.strictObject({
  summary: z.string().nullable(), titles: z.array(z.string()), gaps: z.array(gap),
  coverage: z.strictObject({ returned: z.number().int(), rejected: z.number().int(), duplicates: z.number().int() }).optional(),
});

export const qualificationSchema = z.strictObject({
  summary: evidence.nullable(),
  entries: z.array(evidence.extend({
    title: label, category: z.enum(["SKILL", "WORK", "PROJECT", "CERTIFICATION", "EDUCATION"]),
    description: z.string().trim().min(1).max(500),
    verification: z.enum(["DOCUMENTED", "REQUIRES_VERIFICATION"]),
    details: details.nullable(),
  })).max(30),
  gaps: z.array(gap).max(5),
});

export type Extraction = z.infer<typeof qualificationSchema>;
export type EvidenceBlock = { ordinal: number; text: string; page: number | null; paragraph: number | null };

export function groundQualifications(result: Extraction, blocks: EvidenceBlock[]) {
  const sources = new Map(blocks.map((block) => [block.ordinal, block]));
  const gaps = new Set(result.gaps);
  const entries = [];
  let rejected = 0;
  let duplicates = 0;
  const titles = new Set<string>();
  const seen = new Set<string>();
  const safe = (text: string) => !protectedCriterion.test(text) && !/@|\[contact removed\]|\[name removed\]|\[personal detail removed\]/i.test(text);
  for (const item of result.entries) {
    const block = sources.get(item.source);
    const citation = block && findExcerpt(block.text, item.excerpt);
    const facts = [item.title, item.description, ...Object.values(item.details ?? {}).flat().filter((part): part is string => typeof part === "string")];
    if (!citation || !safe(citation.excerpt) || facts.some((part) => !safe(part) || !findExcerpt(citation.excerpt, part))) {
      gaps.add("MISSING_REFERENCES");
      rejected++;
      continue;
    }
    const identity = JSON.stringify([item.category, item.title, item.source, citation.excerpt]);
    if (seen.has(identity)) { duplicates++; continue; }
    seen.add(identity);
    if (item.category === "WORK") titles.add(item.title);
    const { excerpt: _excerpt, source: _source, ...claim } = item;
    void _excerpt;
    void _source;
    entries.push({ ...claim, details: claim.details ?? {}, sourceQuote: citation.excerpt, sourceOrdinal: block.ordinal, sourcePage: block.page, sourceParagraph: block.paragraph });
  }
  const summaryBlock = result.summary && sources.get(result.summary.source);
  const summaryCitation = summaryBlock && result.summary && findExcerpt(summaryBlock.text, result.summary.excerpt);
  const summary = summaryCitation && safe(summaryCitation.excerpt) ? summaryCitation.excerpt : null;
  if (result.summary && !summary) gaps.add("MISSING_REFERENCES");
  if (!entries.length) gaps.add("LIMITED_TEXT");
  return { entries, profile: { summary, titles: [...titles], gaps: [...gaps], coverage: { returned: result.entries.length, rejected, duplicates } } };
}
