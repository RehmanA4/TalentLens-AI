import { sampleJd, sampleTitle } from "@/features/campaigns/jd-sample";
import type { JdAnalysis } from "@/features/campaigns/jd-schema";
import { AnalysisError } from "./errors";

export function demoAnalysis(description: string): JdAnalysis {
  const normalize = (input: string) => input.replace(/\s+/g, " ").trim();
  if (normalize(description) !== normalize(sampleJd)) throw new AnalysisError("FIXTURE_UNAVAILABLE");
  return {
    role: {
      title: sampleTitle, department: "Platform Engineering", seniority: null, employmentType: "Full-time", location: "Remote in Canada",
      summary: "Build internal logistics tooling and maintain the platform's APIs and integration tests.",
      responsibilities: ["Maintain PostgreSQL-backed TypeScript APIs.", "Write workflow integration tests.", "Collaborate in incident reviews."],
    },
    requirements: [
      { title: "TypeScript API development", description: "Design and maintain TypeScript HTTP APIs backed by PostgreSQL.", category: "TECHNICAL", priority: "REQUIRED", excerpt: "Design and maintain TypeScript HTTP APIs backed by PostgreSQL.", clarification: null },
      { title: "Automated integration testing", description: "Write automated integration tests for dispatch and inventory workflows.", category: "TECHNICAL", priority: "REQUIRED", excerpt: "Write automated integration tests for dispatch and inventory workflows.", clarification: null },
      { title: "Incident review collaboration", description: "Collaborate with operations colleagues during incident reviews.", category: "RESPONSIBILITY", priority: "REQUIRED", excerpt: "Collaborate with operations colleagues during incident reviews.", clarification: null },
      { title: "PostgreSQL query tuning", description: "Experience with PostgreSQL query tuning.", category: "TOOLS", priority: "PREFERRED", excerpt: "Experience with PostgreSQL query tuning is preferred.", clarification: null },
      { title: "Experience with similar platforms", description: "Experience with similar platforms.", category: "EXPERIENCE", priority: "REQUIRED", excerpt: "Experience with similar platforms is required.", clarification: "The description does not define a similar platform." },
    ],
    findings: [
      { type: "AMBIGUOUS", detail: "The phrase “similar platforms” does not identify the workflows, scale, or experience the recruiter expects." },
      { type: "MISSING", detail: "The description does not specify seniority." },
    ],
    questions: ["What previous workflows would demonstrate experience with a similar platform?", "Is there a defined seniority level for the role?"],
  };
}
