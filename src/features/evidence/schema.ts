import { z } from "zod";
import { AnalysisError } from "@/lib/ai/errors";
import { protectedCriterion } from "@/features/campaigns/jd-schema";

export const evidenceLabels = {
  SUPPORTED: "Supported",
  PARTIALLY_SUPPORTED: "Partially supported",
  NOT_DOCUMENTED: "Not documented",
  REQUIRES_VERIFICATION: "Requires verification",
} as const;
export const analysisLabels = {
  NOT_ANALYSED: "Not analysed", ANALYSING: "Analysing", COMPLETED: "Completed", FAILED: "Failed", STALE: "Stale",
} as const;
export function sourceLabel(source: { page: number | null; paragraph: number | null }) {
  return source.page !== null ? `Page ${source.page}` : source.paragraph !== null ? `Paragraph ${source.paragraph}` : "Location unavailable";
}
export const evidenceStatuses = z.enum(["SUPPORTED", "PARTIALLY_SUPPORTED", "NOT_DOCUMENTED", "REQUIRES_VERIFICATION"]);
export const evidenceSchema = z.strictObject({
  results: z.array(z.strictObject({
    requirementId: z.string(),
    status: evidenceStatuses,
    citationIds: z.array(z.number().int().positive()).max(3),
  })).min(1).max(12),
});
export type EvidenceOutput = z.infer<typeof evidenceSchema>;
export type Requirement = { id: string; title: string | null; description: string; clarification: string | null };
export type Segment = { id: string; ordinal: number; text: string; page: number | null; paragraph: number | null };
export type Qualification = { id: string; sourceOrdinal: number | null; sourceQuote: string | null };
type Citation = {
  id: number; segmentId: string; source: number; page: number | null; paragraph: number | null;
  quote: string; startOffset: number; endOffset: number; qualificationIds: string[];
};

export const privateOrInstruction = /@|\[(?:contact|link|name|personal detail) removed\]|(?:ignore|override|disregard)\b.{0,50}\b(?:instructions?|prompt|system)|\b(?:system prompt|assistant directive)\s*:/i;

export function citationCatalog(segments: Segment[], qualifications: Qualification[]) {
  const citations: Citation[] = [];
  const seen = new Set<string>();
  const add = (segment: Segment, quote: string) => {
    const startOffset = segment.text.indexOf(quote);
    const key = segment.id + ":" + quote;
    if (quote.length < 8 || quote.length > 500 || startOffset < 0 || seen.has(key)
      || protectedCriterion.test(quote) || privateOrInstruction.test(quote) || citations.length >= 160) return;
    seen.add(key);
    citations.push({
      id: citations.length + 1, segmentId: segment.id, source: segment.ordinal,
      page: segment.page, paragraph: segment.paragraph, quote, startOffset, endOffset: startOffset + quote.length,
      qualificationIds: qualifications.filter((item) => item.sourceOrdinal === segment.ordinal
        && item.sourceQuote && quote.includes(item.sourceQuote)).map((item) => item.id),
    });
  };
  for (const item of qualifications) {
    const segment = segments.find(({ ordinal }) => ordinal === item.sourceOrdinal);
    if (segment && item.sourceQuote) add(segment, item.sourceQuote);
  }
  // Include canonical professional passages the extraction pass may have missed.
  for (const segment of segments) {
    for (const line of segment.text.split("\n")) {
      if (line.trim().length <= 500) add(segment, line.trim());
      else for (const sentence of line.split(/(?<=[.!?])\s+/)) add(segment, sentence.trim());
    }
  }
  return citations;
}

const common = new Set("about along applied based built collaborate colleague demonstrated develop experience familiar help include knowledge maintain preferred required respective similar software support using within with work worked write year".split(" "));
function terms(text: string) {
  return new Set((text.toLowerCase().match(/[a-z][a-z+#.\d-]+/g) ?? []).map((word) => word.replace(/\.$/, "").replace(/(?:es|s)$/, ""))
    .filter((word) => word.length >= 3 && !common.has(word)));
}

export function localEvidence(requirements: Requirement[], catalog: Citation[]): EvidenceOutput {
  return { results: requirements.map((requirement) => {
    const focus = terms((requirement.title ?? "") + " " + requirement.description);
    const citation = catalog.find((entry) => entry.qualificationIds.length > 0 &&
      [...terms(entry.quote)].filter(term => focus.has(term)).length >= Math.min(2, focus.size || 1));
    return {
      requirementId: requirement.id,
      status: citation || requirement.clarification ? "REQUIRES_VERIFICATION" : "NOT_DOCUMENTED",
      citationIds: citation ? [citation.id] : [],
    };
  }) };
}

const explanations = {
  SUPPORTED: "The cited resume passage documents evidence addressing this requirement.",
  PARTIALLY_SUPPORTED: "The cited passage addresses part of this requirement. Confirm the remaining scope with the candidate.",
  NOT_DOCUMENTED: "The reviewed resume passages provided no identifiable evidence for this requirement.",
  REQUIRES_VERIFICATION: "The available information needs recruiter clarification before this requirement can be assessed.",
};

export function groundEvidence(output: EvidenceOutput, requirements: Requirement[], catalog: Citation[]) {
  if (requirements.length !== output.results.length) throw new AnalysisError("INVALID_OUTPUT");
  const seen = new Set<string>();
  return output.results.map(({ requirementId, status: reportedStatus, citationIds }) => {
    const requirement = requirements.find(({ id }) => id === requirementId);
    if (!requirement || seen.has(requirementId) || new Set(citationIds).size !== citationIds.length
        || protectedCriterion.test((requirement.title ?? "") + " " + requirement.description)) throw new AnalysisError("INVALID_OUTPUT");
    seen.add(requirementId);
    const positive = reportedStatus === "SUPPORTED" || reportedStatus === "PARTIALLY_SUPPORTED";
    if ((positive && !citationIds.length) || (reportedStatus === "NOT_DOCUMENTED" && citationIds.length)) throw new AnalysisError("INVALID_OUTPUT");
    const criterion = (requirement.title ?? "") + " " + requirement.description;
    const focus = terms(criterion);
    const citations = citationIds.map((id) => {
      const citation = catalog.find((entry) => entry.id === id);
      if (!citation) throw new AnalysisError("INVALID_OUTPUT");
      if (positive && !Array.from(terms(citation.quote)).some((term) => focus.has(term))) throw new AnalysisError("INVALID_OUTPUT");
      return citation;
    });
    const durations = [...criterion.matchAll(/\b\d+\+?\s*(?:years?|months?)\b/gi)];
    if (reportedStatus === "SUPPORTED" && durations.some(([duration]) =>
      !citations.some(({ quote }) => quote.toLowerCase().includes(duration.toLowerCase())))) throw new AnalysisError("INVALID_OUTPUT");
    // A recruiter-approved clarification keeps otherwise grounded evidence open for review.
    const status = reportedStatus === "SUPPORTED" && requirement.clarification ? "REQUIRES_VERIFICATION" : reportedStatus;
    return {
      requirementId, status, explanation: explanations[status],
      verification: status === "REQUIRES_VERIFICATION" || status === "PARTIALLY_SUPPORTED"
        ? requirement.clarification ?? `Ask for a concrete example and documented scope for ${requirement.title ?? "this requirement"}.` : null,
      qualificationIds: [...new Set(citations.flatMap((entry) => entry.qualificationIds))],
      excerpts: citations.map(({ segmentId, startOffset, endOffset, quote }) => ({ segmentId, startOffset, endOffset, quote })),
    };
  });
}

export function evidenceState(run: { setId: string; status: string; leaseUntil: Date | null } | undefined, current: string | null, now = new Date()): keyof typeof analysisLabels {
  if (!run) return "NOT_ANALYSED";
  if (run.setId !== current) return "STALE";
  if (run.status === "COMPLETED") return "COMPLETED";
  return run.status === "PROCESSING" && run.leaseUntil && run.leaseUntil > now ? "ANALYSING" : "FAILED";
}
