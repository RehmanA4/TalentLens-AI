import "server-only";
import { z } from "zod";
import { db } from "@/lib/db/client";
import type { Prisma, ResumeDocument } from "@/generated/prisma/client";
import { CampaignError } from "@/features/campaigns/data";
import { processingView } from "./intake";
import { profileSchema } from "./qualification-schema";
import { mime } from "./files";

export function blindView(defaultBlind: boolean, requested?: string | null) {
  return requested === "0" ? false : requested === "1" ? true : defaultBlind;
}

export async function campaignChoices(workspaceId: string) {
  const records = await db().hiringCampaign.findMany({
    where: { workspaceId }, orderBy: [{ updatedAt: "desc" }, { id: "asc" }], take: 50,
    select: {
      id: true, title: true, status: true, jdRevision: true,
      requirementSets: { where: { approvedAt: { not: null } }, select: { jdRevision: true }, orderBy: { revision: "desc" }, take: 1 },
    },
  });
  return records.map(({ id, title, status, jdRevision, requirementSets }) => ({
    id, title, ready: status === "ACTIVE" && requirementSets[0]?.jdRevision === jdRevision,
  }));
}

function resumeView(record: ResumeDocument, blind: boolean) {
  const format = record.mimeType === mime.pdf ? "PDF" : "DOCX";
  return {
    id: record.id, candidateId: record.candidateId, campaignId: record.campaignId, format, fileSize: record.fileSize,
    filename: blind ? `Resume (${format})` : record.originalName ?? `Resume (${format})`,
    ...processingView(record), createdAt: record.createdAt.toISOString(),
  };
}

export async function ownedResume(workspaceId: string, id: string) {
  const record = await db().resumeDocument.findFirst({ where: { id, workspaceId } });
  if (!record) throw new CampaignError("NOT_FOUND", 404, "Resume unavailable.");
  return record;
}

export async function getResume(workspaceId: string, id: string, blind: boolean) {
  return resumeView(await ownedResume(workspaceId, id), blind);
}

export async function listResumes(workspaceId: string, campaignId: string, blind: boolean) {
  if (!(await db().hiringCampaign.findFirst({ where: { id: campaignId, workspaceId }, select: { id: true } }))) {
    throw new CampaignError("NOT_FOUND", 404, "Campaign unavailable.");
  }
  const records = await db().resumeDocument.findMany({
    where: { workspaceId, campaignId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 50,
    include: { candidate: { select: { alias: true } } },
  });
  return records.map((record) => ({ ...resumeView(record, blind), alias: record.candidate.alias }));
}

export const candidateFilter = z.object({
  campaignId: z.uuid().optional(),
  q: z.string().trim().max(120).default(""),
  status: z.enum(["QUEUED", "EXTRACTING_TEXT", "EXTRACTING_QUALIFICATIONS", "COMPLETED", "FAILED", "REQUIRES_ATTENTION"]).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

export async function listCandidates(workspaceId: string, filter: z.infer<typeof candidateFilter>, blind: boolean) {
  const where: Prisma.CandidateWhereInput = { workspaceId, campaignId: filter.campaignId };
  if (filter.q) {
    const search = { contains: filter.q, mode: "insensitive" as const };
    where.OR = [
      { alias: search }, { campaign: { title: search } },
      { runs: { some: { purpose: "EXTRACTION", qualifications: { some: { category: "WORK", title: search } } } } },
      ...(!blind ? [{ resumes: { some: { originalName: search } } }] : []),
    ];
  }
  if (filter.status === "FAILED") {
    where.resumes = { some: { OR: [
      { processing: "FAILED" },
      { processing: { in: ["EXTRACTING_TEXT", "EXTRACTING_QUALIFICATIONS"] }, leaseUntil: { lte: new Date() } },
    ] } };
  } else if (filter.status) {
    const active = filter.status === "EXTRACTING_TEXT" || filter.status === "EXTRACTING_QUALIFICATIONS";
    where.resumes = { some: { processing: filter.status, ...(active && { leaseUntil: { gt: new Date() } }) } };
  }
  const take = 20;
  const [rows, count] = await Promise.all([
    db().candidate.findMany({
      where, skip: (filter.page - 1) * take, take, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: { campaign: { select: { title: true } }, resumes: { take: 1, orderBy: { createdAt: "desc" } },
        runs: { where: { purpose: "EXTRACTION", status: "COMPLETED" }, take: 1, orderBy: { createdAt: "desc" },
          select: { profile: true, _count: { select: { qualifications: true } } } } },
    }),
    db().candidate.count({ where }),
  ]);
  return {
    page: filter.page, pages: Math.max(1, Math.ceil(count / take)),
    items: rows.map((row) => {
      const run = row.runs[0];
      const profile = profileSchema.safeParse(run?.profile);
      return { id: row.id, alias: row.alias, campaign: row.campaign.title, createdAt: row.createdAt.toISOString(),
        resume: row.resumes[0] ? resumeView(row.resumes[0], blind) : null,
        title: profile.success ? profile.data.titles[0] : undefined, qualifications: run?._count.qualifications ?? 0 };
    }),
  };
}

export async function getCandidate(workspaceId: string, id: string, blind: boolean) {
  const candidate = await db().candidate.findFirst({
    where: { id, workspaceId },
    include: {
      campaign: { select: { title: true } }, contact: !blind,
      resumes: { orderBy: { createdAt: "desc" }, take: 1, include: { segments: { orderBy: { ordinal: "asc" } } } },
      runs: { where: { purpose: "EXTRACTION", status: "COMPLETED" }, orderBy: { createdAt: "desc" }, take: 1, include: { qualifications: true } },
    },
  });
  if (!candidate) throw new CampaignError("NOT_FOUND", 404, "Candidate unavailable.");
  const resume = candidate.resumes[0];
  const run = candidate.runs[0];
  const profile = profileSchema.safeParse(run?.profile);
  return {
    id, alias: candidate.alias, campaign: candidate.campaign.title,
    contact: blind ? null : candidate.contact && { name: candidate.contact.name, email: candidate.contact.email },
    resume: resume ? resumeView(resume, blind) : null,
    sources: resume?.segments.map(({ ordinal, text, page, paragraph }) => ({ ordinal, text, page, paragraph })) ?? [],
    profile: profile.success ? profile.data : null,
    provenance: run ? { provider: run.origin, model: run.model, version: run.extractionVersion, completedAt: run.completedAt?.toISOString() } : null,
    qualifications: run?.qualifications.map(({ id, title, category, description, details, verification, sourceOrdinal, sourceQuote }) =>
      ({ id, title, category, description, details, verification, sourceOrdinal, sourceQuote })) ?? [],
  };
}

export async function deleteRecord(workspaceId: string, actorId: string, kind: "resume" | "candidate", id: string) {
  await db().$transaction(async (tx) => {
    if (kind === "candidate") {
      const changed = await tx.candidate.deleteMany({ where: { workspaceId, id } });
      if (!changed.count) throw new CampaignError("NOT_FOUND", 404, "Candidate unavailable.");
    } else {
      const document = await tx.resumeDocument.findFirst({ where: { workspaceId, id }, select: { candidateId: true } });
      if (!document) throw new CampaignError("NOT_FOUND", 404, "Resume unavailable.");
      const changed = await tx.resumeDocument.deleteMany({ where: { workspaceId, id } });
      if (!changed.count) throw new CampaignError("NOT_FOUND", 404, "Resume unavailable.");
      await tx.candidate.deleteMany({ where: { workspaceId, id: document.candidateId, resumes: { none: {} } } });
    }
    await tx.auditEvent.create({ data: {
      workspaceId, actorId, entityType: kind === "candidate" ? "Candidate" : "ResumeDocument", entityId: id,
      action: kind === "candidate" ? "CANDIDATE_DELETED" : "RESUME_DELETED",
    } });
  });
}
