import "server-only";
import { demoAnalysis } from "@/lib/ai/demo";
import { sampleJd } from "@/features/campaigns/jd-sample";
import type { citationCatalog, EvidenceOutput, Requirement } from "./schema";

const sampleCriteria = demoAnalysis(sampleJd).requirements;

export function fixtureEvidence(sampleId: string, requirements: Requirement[], catalog: ReturnType<typeof citationCatalog>): EvidenceOutput {
  return { results: requirements.map((requirement) => {
    const index = sampleCriteria.findIndex(({ title, description }) => title === requirement.title && description === requirement.description);
    const result = (status: EvidenceOutput["results"][number]["status"], terms?: string) => {
      const citation = terms && catalog.find(({ quote }) => quote.includes(terms));
      if (terms && !citation) return { requirementId: requirement.id, status: "REQUIRES_VERIFICATION" as const, citationIds: [] };
      return { requirementId: requirement.id, status, citationIds: citation ? [citation.id] : [] };
    };
    if (index === -1) return result("REQUIRES_VERIFICATION");
    if (index === 4) return result("REQUIRES_VERIFICATION", sampleId === "sample-07" ? "end date unconfirmed" : undefined);
    if (sampleId === "sample-01" && index === 0) return result("SUPPORTED", "TypeScript and PostgreSQL for internal HTTP APIs");
    if (sampleId === "sample-01" && index === 1) return result("PARTIALLY_SUPPORTED", "added transaction tests");
    if (sampleId === "sample-02" && index === 0) return result("PARTIALLY_SUPPORTED", "React and TypeScript");
    if (sampleId === "sample-04" && index === 2) return result("PARTIALLY_SUPPORTED", "authored incident procedures");
    if (sampleId === "sample-06" && index === 2) return result("PARTIALLY_SUPPORTED", "Maintained incident runbooks");
    if (sampleId === "sample-07" && index === 1) return result("REQUIRES_VERIFICATION", "Helped with integrations");
    return result("NOT_DOCUMENTED");
  }) };
}
