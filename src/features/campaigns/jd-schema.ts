import { z } from "zod";

export const categories = {
  TECHNICAL: "Technical skills",
  EXPERIENCE: "Professional experience",
  EDUCATION: "Education",
  CERTIFICATION: "Certifications",
  TOOLS: "Tools and technologies",
  RESPONSIBILITY: "Role-specific responsibilities",
  OTHER: "Other job-related qualifications",
} as const;

const text = (max: number) => z.string().trim().min(1).max(max);

export const criterion = z.strictObject({
  title: text(160),
  description: text(500),
  category: z.enum(["TECHNICAL", "EXPERIENCE", "EDUCATION", "CERTIFICATION", "TOOLS", "RESPONSIBILITY", "OTHER"]),
  priority: z.enum(["REQUIRED", "PREFERRED"]),
});

const extracted = criterion.extend({ excerpt: text(1000), clarification: text(300).nullable() });
export const findingTypes = {
  AMBIGUOUS: "Ambiguous requirements",
  CONFLICTING: "Conflicting criteria",
  MISSING: "Missing information",
  QUESTIONABLE: "Potentially inappropriate criteria",
} as const;

export const jdAnalysisSchema = z.strictObject({
  role: z.strictObject({
    title: text(160).nullable(), department: text(160).nullable(),
    seniority: text(160).nullable(), employmentType: text(160).nullable(), location: text(160).nullable(),
    summary: text(600), responsibilities: z.array(text(300)).max(8),
  }),
  requirements: z.array(extracted).max(12),
  findings: z.array(z.strictObject({ type: z.enum(["AMBIGUOUS", "CONFLICTING", "MISSING", "QUESTIONABLE"]), detail: text(300) })).max(12),
  questions: z.array(text(300)).max(8),
});

export const persistedAnalysisSchema = jdAnalysisSchema.extend({
  requirements: z.array(extracted.extend({ line: z.number().int().positive() })).max(12),
});

export type JdAnalysis = z.infer<typeof jdAnalysisSchema>;
export type Criterion = z.infer<typeof criterion>;

export const protectedCriterion = /\b(?:gender|sex at birth|male only|female only|men only|women only|race (?:preference|required|only)|racial|ethnicity|ethnic|religion|religious|nationality|national origin|marital status|pregnan\w*|disabilit\w*|able.bodied|sexual orientation|age limit|young (?:candidate|applicant|engineer|professional|person)|native (?:English|speaker)|(?:aged?\s+\d{2})|(?:\d{2}\s*(?:years? old|year.old)))\b/i;

function positions(source: string) {
  const offsets: number[] = [];
  let normalized = "";
  for (const word of source.matchAll(/\S+/g)) {
    const start = word.index;
    if (normalized) {
      normalized += " ";
      offsets.push(start - 1);
    }
    normalized += word[0];
    for (let index = 0; index < word[0].length; index++) offsets.push(start + index);
  }
  return { normalized, offsets };
}

export function findExcerpt(source: string, excerpt: string) {
  const { normalized, offsets } = positions(source);
  const quote = excerpt.replace(/\s+/g, " ").trim();
  if (!quote) return null;
  const position = normalized.indexOf(quote);
  if (position < 0 || /\w/.test(normalized[position - 1] ?? "") && /\w/.test(quote[0]) ||
      /\w/.test(normalized[position + quote.length] ?? "") && /\w/.test(quote.at(-1) ?? "")) return null;
  const start = offsets[position];
  const end = offsets[position + quote.length - 1] + 1;
  return { excerpt: source.slice(start, end), line: source.slice(0, start).split(/\r\n|\n|\r/).length };
}

export function groundAnalysis(analysis: JdAnalysis, source: string) {
  const requirements = [];
  const findings = [...analysis.findings];
  for (const { excerpt, ...requirement } of analysis.requirements) {
    const citation = findExcerpt(source, excerpt);
    if (!citation) return null;
    if ([requirement.title, requirement.description, citation.excerpt].some((part) => protectedCriterion.test(part))) {
      if (!findings.some((finding) => finding.type === "QUESTIONABLE")) {
        if (findings.length === 12) findings.pop();
        findings.push({ type: "QUESTIONABLE", detail: "One or more proposed criteria referenced a personal characteristic. Review the job description for job-related criteria." });
      }
      continue;
    }
    for (const duration of (requirement.title + " " + requirement.description).matchAll(/\b\d+\+?\s*(?:years?|months?)\b/gi)) {
      if (!citation.excerpt.toLowerCase().includes(duration[0].toLowerCase())) return null;
    }
    requirements.push({ ...requirement, ...citation });
  }
  const role = { ...analysis.role };
  for (const key of ["title", "department", "seniority", "employmentType", "location"] as const) {
    const label = role[key];
    if (label && !findExcerpt(source, label)) role[key] = null;
  }
  return { ...analysis, role, findings, requirements };
}

export type GroundedAnalysis = NonNullable<ReturnType<typeof groundAnalysis>>;
