import "server-only";
import { db } from "@/lib/db/client";
import { CampaignError, ownCampaign } from "@/features/campaigns/data";
import { evidenceState } from "./schema";
import { matchPurpose } from "./service";

export async function candidateEvidence(workspaceId: string, candidateId: string) {
  const candidate = await db().candidate.findFirst({
    where: { id: candidateId, workspaceId },
    select: {
      id: true, alias: true, review: true, reviewNotes: true, decisionNotes: true, reviewedSetId: true, stage: true, campaignId: true,
      campaign: { select: { status: true, jdRevision: true,
        requirementSets: { where: { approvedAt: { not: null } }, orderBy: { revision: "desc" }, take: 1,
          select: { id: true, revision: true, jdRevision: true } },
      } },
      resumes: { where: { processing: "COMPLETED" }, select: { id: true }, take: 1 },
      runs: { where: { purpose: matchPurpose }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1, select: {
        id: true, setId: true, status: true, origin: true, model: true, extractionVersion: true, leaseUntil: true, errorCode: true, completedAt: true,
        set: { select: { revision: true } },
        evidence: { orderBy: { requirement: { displayOrder: "asc" } }, select: {
          id: true, requirementId: true, status: true, explanation: true, verification: true, qualificationIds: true,
          flagged: true, reviewedAt: true, requirement: { select: { title: true, description: true, priority: true, category: true } },
          excerpts: { orderBy: [{ segment: { ordinal: "asc" } }, { startOffset: "asc" }], select: {
            id: true, quote: true, segment: { select: { ordinal: true, page: true, paragraph: true } },
          } },
        } },
      } },
    },
  });
  if (!candidate) throw new CampaignError("NOT_FOUND", 404, "Candidate unavailable.");
  const { campaign, resumes, runs, reviewedSetId, ...recruiter } = candidate;
  const approved = campaign.requirementSets[0];
  const currentId = campaign.status === "ACTIVE" && approved?.jdRevision === campaign.jdRevision ? approved.id : null;
  const run = runs[0];
  const status = evidenceState(run, currentId);
  return { ...recruiter, status, currentId, reviewedCurrent: status === "COMPLETED" && reviewedSetId === currentId && recruiter.review === "REVIEWED",
    eligible: Boolean(currentId && resumes.length),
    analysis: run ? { id: run.id, setId: run.setId, revision: run.set.revision, provider: run.origin, model: run.model,
      version: run.extractionVersion, error: run.errorCode ?? (status === "FAILED" ? "INTERRUPTED" : null),
      completedAt: run.completedAt?.toISOString() ?? null, rows: run.evidence.map(({ reviewedAt, ...row }) => ({ ...row, reviewed: Boolean(reviewedAt) })),
    } : null,
  };
}

export async function campaignEvidence(workspaceId: string, campaignId: string) {
  const campaign = await ownCampaign(workspaceId, campaignId);
  if (!campaign) throw new CampaignError("NOT_FOUND", 404, "Campaign unavailable.");
  const snapshot = campaign.requirementSets[0];
  const currentId = campaign.status === "ACTIVE" && snapshot?.jdRevision === campaign.jdRevision ? snapshot.id : null;
  const [resumes, candidates] = await Promise.all([
    db().resumeDocument.count({ where: { workspaceId, campaignId } }),
    db().candidate.findMany({
      where: { workspaceId, campaignId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, alias: true, review: true, stage: true,
        resumes: { where: { processing: "COMPLETED" }, select: { id: true }, take: 1 },
        runs: { where: { purpose: { in: ["EXTRACTION", matchPurpose] } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: {
            purpose: true, setId: true, status: true, leaseUntil: true,
            qualifications: { where: { category: "SKILL" }, select: { title: true, description: true } },
            evidence: { select: { id: true, requirementId: true, status: true } },
          },
        },
      },
    }),
  ]);
  const rows = candidates.map(({ resumes, runs, ...candidate }) => {
    const match = runs.find(({ purpose }) => purpose === matchPurpose);
    const status = evidenceState(match, currentId);
    const skills = runs.find(({ purpose, status }) => purpose === "EXTRACTION" && status === "COMPLETED")?.qualifications ?? [];
    return { ...candidate, status, processed: Boolean(resumes.length), evidence: status === "COMPLETED" ? match?.evidence ?? [] : [],
      skills: skills.map(({ title, description }) => ({ title: title ?? description, description })),
    };
  });
  return { id: campaignId, title: campaign.title, currentId, revision: snapshot?.revision ?? null,
    requirements: currentId ? snapshot.requirements.map(({ id, title, description, priority }) => ({ id, title, description, priority })) : [],
    candidates: rows,
    counts: {
      "Uploaded resumes": resumes, "Processed candidates": rows.filter(({ processed }) => processed).length,
      "Awaiting analysis": rows.filter(({ processed, status }) => processed && status === "NOT_ANALYSED").length,
      "Analysing": rows.filter(({ status }) => status === "ANALYSING").length,
      "Analysed": rows.filter(({ status }) => status === "COMPLETED").length,
      "Failed": rows.filter(({ status }) => status === "FAILED").length,
      "Stale": rows.filter(({ status }) => status === "STALE").length,
      "Reviewed": rows.filter(({ review }) => review === "REVIEWED").length,
      "Shortlisted": rows.filter(({ stage }) => stage === "SHORTLISTED").length,
    },
  };
}
