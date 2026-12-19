import { db } from "@/lib/db/client";
import { requireWorkspace } from "@/lib/auth/session";
import { campaignList } from "@/features/campaigns/data";
import { Overview } from "@/components/dashboard/overview";

export const metadata = { title: "Dashboard" };

export default async function Dashboard() {
  const { user, workspace } = await requireWorkspace();
  const workspaceId = workspace.id;
  const [campaigns, campaignCount, uploaded, reviewed, shortlisted, logs, approved, described, evidence, interviews, postings] = await Promise.all([
    campaignList(workspaceId, 4),
    db().hiringCampaign.count({ where: { workspaceId } }),
    db().resumeDocument.count({ where: { workspaceId } }),
    db().candidate.count({ where: { workspaceId, review: "REVIEWED" } }),
    db().candidate.count({ where: { workspaceId, stage: "SHORTLISTED" } }),
    db().auditEvent.findMany({ where: { workspaceId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 5 }),
    db().hiringCampaign.count({ where: { workspaceId, status: "ACTIVE" } }),
    db().hiringCampaign.count({ where: { workspaceId, jobDescription: { not: "" } } }),
    db().qualificationRun.count({ where: { workspaceId, purpose: "REQUIREMENT_MATCH", status: "COMPLETED" } }),
    db().interviewKit.count({ where: { workspaceId } }),
    db().jobPosting.count({ where: { campaign: { workspaceId } } }),
  ]);
  const labels = {
    CAMPAIGN_CREATED: "Campaign created", CAMPAIGN_UPDATED: "Campaign updated", CAMPAIGN_ARCHIVED: "Campaign archived",
    CAMPAIGN_DELETED: "Campaign deleted", JD_ANALYSIS_COMPLETED: "Job description analysed", JD_ANALYSIS_FAILED: "Analysis failed",
    REQUIREMENTS_UPDATED: "Requirement draft updated", REQUIREMENTS_APPROVED: "Requirements approved",
    RESUME_UPLOADED: "Resume uploaded", RESUME_PROCESSED: "Resume qualifications extracted", RESUME_FAILED: "Resume processing failed",
    RESUME_DELETED: "Resume deleted", CANDIDATE_DELETED: "Candidate deleted", STAGE_CHANGED: "Pipeline stage changed",
    EVIDENCE_COMPLETED: "Requirement evidence analysed", EVIDENCE_FAILED: "Evidence analysis needs attention",
    CANDIDATE_REVIEW_UPDATED: "Recruiter review updated",
    POSTING_GENERATED: "Job posting draft generated", POSTING_EDITED: "Job posting draft saved",
    INTERVIEW_KIT_GENERATED: "Interview kit generated", INTERVIEW_KIT_EDITED: "Interview kit saved",
    INTERVIEW_FEEDBACK_RECORDED: "Interview feedback recorded", PIPELINE_UPDATED: "Pipeline details updated",
  };
  const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
  const activity = logs.map((log) => ({
    id: log.id, action: labels[log.action], date: date.format(log.createdAt),
    title: typeof log.metadata === "object" && log.metadata !== null && "title" in log.metadata && typeof log.metadata.title === "string" ? log.metadata.title : "Workspace update",
  }));
  return <Overview name={user.name} counts={[campaignCount, uploaded, reviewed, shortlisted]} campaigns={campaigns} activity={activity} approved={approved > 0} milestones={[campaignCount > 0, described > 0, approved > 0, uploaded > 0, evidence > 0, interviews > 0 && postings > 0]} />;
}
