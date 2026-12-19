import type { Configuration, PostingCampaign } from "./model";

export const platformInfo = {
  GENERAL_JOB_BOARD: { name: "General advertisement" },
  LINKEDIN: { name: "LinkedIn", audience: "Professional networks and role specialists", advantage: "Useful for role context and sharing within relevant professional networks.",
    format: "A concise opening, clear responsibilities and qualifications, and a direct call to apply.",
    guidance: "Keep the title conventional and put the strongest role detail in the opening.", limitation: "Review the employer account and local listing options before posting.",
    source: "https://business.linkedin.com/talent-solutions/post-jobs" },
  INDEED: { name: "Indeed", audience: "Active job seekers across industries", advantage: "A straightforward option for searchable, structured job descriptions.",
    format: "A recognizable job title, location and employment details, followed by responsibilities and requirements.",
    guidance: "Use terms candidates would search for and match the employer listing fields to the draft.",
    limitation: "Employer requirements and visibility options can vary by market.", source: "https://www.indeed.com/hire/resources/howtohub/how-to-write-a-job-description" },
  NAUKRI: { name: "Naukri", audience: "Job seekers in the Indian market", advantage: "An India-focused option for clearly defined skills and experience.",
    format: "Role title, India work location, core skills, employment type, and documented experience expectations.",
    guidance: "Confirm the hiring city or remote arrangement and use established role and skill terms.",
    limitation: "Check geographic relevance and employer access for the specific campaign.", source: "https://www.naukri.com/" },
  WELLFOUND: { name: "Wellfound", audience: "Candidates interested in startups", advantage: "A relevant channel when applicants benefit from startup and team context.",
    format: "Explain the work and ownership, with company stage or context where supplied.",
    guidance: "Describe actual team scope and ownership. Include equity or compensation only if verified by the employer.",
    limitation: "A startup-focused audience may be a weaker fit for some established organizations.", source: "https://wellfound.com/recruit/overview" },
  INTERNSHALA: { name: "Internshala", audience: "Students, interns, and early-career candidates", advantage: "A channel to consider for India-focused internships and graduate opportunities.",
    format: "Lead with responsibilities and learning scope. Include dates, duration, and stipend if available.",
    guidance: "Confirm the program details and verify employer eligibility before listing.",
    limitation: "Usually a weaker fit for experienced or senior hiring.", source: "https://internshala.com/" },
  COMPANY_CAREERS: { name: "Company careers page", audience: "Candidates applying directly to the employer", advantage: "A place for a complete description under the employer’s control.",
    format: "A complete role description with qualifications and the recruiter’s application instructions.",
    guidance: "Align the published text with the employer’s application form and internal review process.",
    limitation: "Reach depends on how candidates discover the employer’s site.", source: null },
} as const;

export function recommendPlatforms(campaign: PostingCampaign, facts: Configuration) {
  const india = /\b(?:india|bengaluru|bangalore|mumbai|pune|hyderabad|delhi|noida|kolkata|chennai|gurugram|gurgaon|ahmedabad)\b/i.test(campaign.location);
  const technical = facts.audience === "TECHNICAL" || /\b(?:engineer|developer|data|security|platform|designer)\b/i.test(campaign.title);
  const early = facts.experience === "ENTRY" || /\b(?:intern|graduate|trainee|entry.level)\b/i.test(campaign.title);
  const internship = campaign.employmentType === "INTERNSHIP";
  const picks = [
    { platform: "LINKEDIN", reason: technical ? "The role targets technical professionals and specialized skills." :
      facts.experience === "SENIOR" ? "Use professional networks to share the senior role with relevant peers." :
        "Share the role with relevant professional communities.", score: facts.experience === "SENIOR" || technical ? 9 : 6 },
    { platform: "INDEED", reason: "A clear title, location and employment type suit a structured general job listing.", score: technical ? 6 : 8 },
    { platform: "COMPANY_CAREERS", reason: facts.organization === "ESTABLISHED" ?
      "An established employer can give direct applicants a full description and a consistent application path." :
      "Maintain a complete job description and application instructions on an employer-owned page.", score: 5 },
    ...(india ? [{ platform: "NAUKRI" as const, reason: "The supplied work location is in India.", score: 10 }] : []),
    ...(facts.organization === "STARTUP" ? [{ platform: "WELLFOUND" as const, reason: "The campaign is for a startup audience.", score: 11 }] : []),
    ...(internship || (india && early) ? [{ platform: "INTERNSHALA" as const, reason: internship
      ? "The supplied employment type is an internship." : "The role targets early-career applicants in India.", score: 12 }] : []),
  ] as const;
  return [...picks].sort((a, b) => b.score - a.score).map(({ platform, reason }) => ({ platform, reason }));
}
