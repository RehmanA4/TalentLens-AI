import "server-only";
import { protectedCriterion } from "@/features/campaigns/jd-schema";
import { privateOrInstruction } from "@/features/evidence/schema";
import type { EvidenceBlock, Extraction } from "./qualification-schema";

const headings: [RegExp, Extraction["entries"][number]["category"]][] = [
  [/^(?:technical )?skills?$/i, "SKILL"],
  [/^(?:(?:professional|work) )?experience$|^employment$/i, "WORK"],
  [/^(?:selected )?projects?$/i, "PROJECT"],
  [/^certifications?$/i, "CERTIFICATION"],
  [/^education$/i, "EDUCATION"],
];

export function localQualifications(blocks: EvidenceBlock[]): Extraction {
  let category: Extraction["entries"][number]["category"] | undefined;
  const entries: Extraction["entries"] = [];
  for (const block of blocks) {
    for (const line of block.text.split("\n")) {
      const excerpt = line.replace(/^\s*[-•]\s*/, "").trim();
      const [prefix, inline] = excerpt.split(/:(.*)/s, 2);
      const heading = headings.find(([pattern]) => pattern.test(prefix.trim()));
      if (heading) category = heading[1];
      const claim = heading ? inline?.trim() : excerpt;
      if (!category || !claim || claim.length < 4 || claim.length > 500 || protectedCriterion.test(claim) || privateOrInstruction.test(claim)) continue;
      entries.push({
        title: claim.slice(0, 160).trimEnd(), description: claim, excerpt: claim, source: block.ordinal,
        category, verification: "DOCUMENTED", details: null,
      });
      if (entries.length === 30) return { entries, summary: null, gaps: ["LIMITED_TEXT"] };
    }
  }
  return { entries, summary: null, gaps: ["LIMITED_TEXT"] };
}
