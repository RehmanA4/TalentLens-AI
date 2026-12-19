import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db/client";
import { readEnv } from "@/lib/env";
import { AnalysisError } from "@/lib/ai/errors";
import { providerConfiguration } from "@/lib/ai/provider";
import { requestGrounded } from "@/lib/ai/grounded-request";
import { allowAttempt } from "@/lib/auth/store";
import { CampaignError, lockCampaign } from "@/features/campaigns/data";
import { customSyntheticAllowed, resumeLimits, validateFile } from "./files";
import { parseResume, parserVersion, ResumeFailure } from "./parser";
import { preprocess } from "./privacy";
import { approvedSample, syntheticExtraction } from "./demo";
import { resumePrompt } from "./prompt";
import { groundQualifications, qualificationSchema } from "./qualification-schema";

import { localQualifications } from "./local-synthetic";

const extractionVersion = "qualification-v2";
const running = ["EXTRACTING_TEXT", "EXTRACTING_QUALIFICATIONS"] as const;
const attention = new Set(["OCR_REQUIRED", "PASSWORD_REQUIRED", "EMPTY_DOCUMENT", "UNSUPPORTED_DOCUMENT",
  "SOURCE_TOO_LONG", "PAGE_LIMIT", "ARCHIVE_LIMIT", "FIXTURE_UNAVAILABLE", "LIVE_SYNTHETIC_ONLY", "NO_QUALIFICATIONS"]);
const noParseRetry = new Set(["OCR_REQUIRED", "PASSWORD_REQUIRED", "EMPTY_DOCUMENT", "UNSUPPORTED_DOCUMENT", "SOURCE_TOO_LONG", "PAGE_LIMIT", "ARCHIVE_LIMIT"]);

export async function requireApproved(tx: Prisma.TransactionClient, workspaceId: string, campaignId: string) {
  const campaign = await lockCampaign(tx, workspaceId, campaignId);
  const set = await tx.requirementSet.findFirst({
    where: { workspaceId, campaignId, approvedAt: { not: null } }, orderBy: { revision: "desc" },
    select: { id: true, jdRevision: true },
  });
  if (campaign.status !== "ACTIVE" || !set || set.jdRevision !== campaign.jdRevision) {
    throw new CampaignError("APPROVAL_REQUIRED", 409, "Approve requirements for the current job description before processing resumes.");
  }
  return set;
}

async function lockSlots(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(90263, 3)`;
}

async function requireSlot(tx: Prisma.TransactionClient) {
  const active = await tx.resumeDocument.count({
    where: { processing: { in: [...running] }, leaseUntil: { gt: new Date() } },
  });
  if (active >= resumeLimits().concurrent) throw new CampaignError("PROCESSING_BUSY", 429, "Processing slots are busy. Try again shortly.");
}

async function fail(workspaceId: string, actorId: string, id: string, leaseId: string, original: unknown) {
  const code = original instanceof ResumeFailure || original instanceof AnalysisError || original instanceof CampaignError
    ? original.code : "PROCESSING_FAILED";
  await db().$transaction(async (tx) => {
    const changed = await tx.resumeDocument.updateMany({
      where: { id, workspaceId, leaseId },
      data: { processing: attention.has(code) ? "REQUIRES_ATTENTION" : "FAILED",
        processingError: code, leaseId: null, leaseUntil: null, processedAt: new Date() },
    });
    if (changed.count) await tx.auditEvent.create({ data: {
      workspaceId, actorId, entityType: "ResumeDocument", entityId: id, action: "RESUME_FAILED", metadata: { code },
    } });
  });
}

export async function acceptResume(workspaceId: string, actorId: string, campaignId: string, batchId: string,
  name: string, media: string, bytes: Buffer, retryId?: string, localConsent = false,
) {
  const limits = resumeLimits();
  const validated = validateFile(name, media, bytes, limits.fileBytes);
  const sample = approvedSample(validated.checksum);
  const allowLocal = customSyntheticAllowed();
  if (readEnv().APP_DATA_MODE === "synthetic_demo" && !sample) {
    throw new CampaignError("SYNTHETIC_ONLY", 422, "This public workspace accepts the supplied synthetic sample resumes only.");
  }
  const lease = randomUUID();
  const reservation = await db().$transaction(async (tx) => {
    await lockSlots(tx);
    await requireApproved(tx, workspaceId, campaignId);
    const existing = await tx.resumeDocument.findFirst({
      where: { workspaceId, campaignId, checksum: validated.checksum },
    });
    if (retryId && existing?.id !== retryId) throw new CampaignError("RETRY_FILE_MISMATCH", 422, "Select the same original file for this retry.");
    const localSynthetic = !sample && allowLocal && (existing?.localSynthetic ?? localConsent);
    if (!sample && !localSynthetic) throw new CampaignError("SYNTHETIC_ONLY", 422, "Load a bundled sample or enable private synthetic uploads and confirm the file contains fully synthetic data.");
    if (existing && !retryId) return { id: existing.id, duplicate: true };
    if (existing && (existing.parserVersion || existing.parseAttempts >= 3 || noParseRetry.has(existing.processingError ?? "") ||
      (existing.leaseUntil && existing.leaseUntil > new Date()))) {
      throw new CampaignError("RETRY_UNAVAILABLE", 409, "This document is already parsed, still processing, or cannot be retried.");
    }
    await requireSlot(tx);
    const state = { processing: "EXTRACTING_TEXT" as const, processingError: null, leaseId: lease,
      leaseUntil: new Date(Date.now() + 25_000), processedAt: null };
    if (existing) {
      await tx.resumeDocument.update({ where: { id: existing.id }, data: { ...state, parseAttempts: { increment: 1 } } });
      return { id: existing.id, duplicate: false };
    }
    const usage = await tx.resumeDocument.aggregate({
      where: { workspaceId, campaignId, batchId }, _count: true, _sum: { fileSize: true },
    });
    if (usage._count >= limits.files || (usage._sum.fileSize ?? 0) + bytes.length > limits.batchBytes) {
      throw new CampaignError("BATCH_LIMIT", 413, "This batch exceeds the configured file count or total size.");
    }
    const alias = `TL-${randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase()}`;
    const candidate = await tx.candidate.create({ data: { workspaceId, campaignId, alias } });
    const doc = await tx.resumeDocument.create({ data: {
      ...state, workspaceId, campaignId, batchId, candidateId: candidate.id, originalName: validated.filename,
      mimeType: validated.media, fileSize: bytes.length, checksum: validated.checksum, localSynthetic, parseAttempts: 1,
    } });
    await tx.auditEvent.create({ data: { workspaceId, actorId, entityType: "ResumeDocument", entityId: doc.id, action: "RESUME_UPLOADED" } });
    return { id: doc.id, duplicate: false };
  });
  if (reservation.duplicate) return reservation;
  try {
    const parsed = preprocess(await parseResume(bytes, validated.kind, limits.textChars));
    if (!parsed.segments.length) throw new ResumeFailure("EMPTY_DOCUMENT");
    await db().$transaction(async (tx) => {
      const document = await tx.resumeDocument.findFirst({
        where: { id: reservation.id, workspaceId, leaseId: lease }, select: { candidateId: true, localSynthetic: true },
      });
      if (!document) throw new ResumeFailure("INTERRUPTED");
      const changed = await tx.resumeDocument.updateMany({
        where: { id: reservation.id, workspaceId, leaseId: lease, leaseUntil: { gt: new Date() } },
        data: { processing: "QUEUED", parserVersion, leaseId: null, leaseUntil: null, sensitiveFound: parsed.sensitive },
      });
      if (!changed.count) throw new ResumeFailure("INTERRUPTED");
      await tx.resumeSegment.createMany({ data: parsed.segments.map((part) => ({ ...part, documentId: reservation.id })) });
      if (!document.localSynthetic && (parsed.name || parsed.email)) await tx.candidateContact.upsert({
        where: { candidateId: document.candidateId },
        create: { candidateId: document.candidateId, name: parsed.name, email: parsed.email },
        update: { name: parsed.name, email: parsed.email },
      });
    });
  } catch (error) {
    await fail(workspaceId, actorId, reservation.id, lease, error);
  }
  return reservation;
}

export async function processResume(workspaceId: string, actorId: string, id: string, cancellation?: AbortSignal) {
  const scoped = await db().resumeDocument.findFirst({ where: { id, workspaceId }, select: {
    campaignId: true, checksum: true, parserVersion: true, processing: true,
  } });
  if (!scoped) throw new CampaignError("NOT_FOUND", 404, "Resume unavailable.");
  if (scoped.processing === "COMPLETED") return;
  if (!scoped.parserVersion) throw new CampaignError("PARSER_REQUIRED", 409, "Re-upload the same file if its text extraction failed.");
  if (!(await allowAttempt("resume-process", workspaceId, 10 * 60_000, 45))) {
    throw new CampaignError("RATE_LIMIT", 429, "The workspace processing limit was reached. Try again later.");
  }
  const lease = randomUUID();
  const reservation = await db().$transaction(async (tx) => {
    await lockSlots(tx);
    const approval = await requireApproved(tx, workspaceId, scoped.campaignId);
    const document = await tx.resumeDocument.findFirst({ where: { id, workspaceId }, include: { segments: { orderBy: { ordinal: "asc" } } } });
    if (!document) throw new CampaignError("NOT_FOUND", 404, "Resume unavailable.");
    if (document.processing === "COMPLETED") return null;
    if (document.leaseUntil && document.leaseUntil > new Date()) throw new CampaignError("PROCESSING_BUSY", 429, "This resume is already processing.");
    if (document.extractAttempts >= 3) throw new CampaignError("RETRY_LIMIT", 409, "The processing retry limit was reached.");
    await requireSlot(tx);
    await tx.resumeDocument.update({ where: { id }, data: {
      processing: "EXTRACTING_QUALIFICATIONS", processingError: null, leaseId: lease, extractAttempts: { increment: 1 },
      leaseUntil: new Date(Date.now() + readEnv().AI_REQUEST_TIMEOUT_MS + 15_000), processedAt: null,
    } });
    return { document, approval };
  });
  if (!reservation) return;
  try {
    const { checksum } = scoped;
    const local = reservation.document.localSynthetic;
    if (!local && !approvedSample(checksum)) throw new ResumeFailure("LIVE_SYNTHETIC_ONLY");
    const provider = local ? null : providerConfiguration();
    const origin = provider?.kind ?? "local_synthetic";
    if (provider && provider.kind !== "fixture" && !(await allowAttempt("resume-live", "global", 60 * 60_000, 60))) {
      throw new CampaignError("RATE_LIMIT", 429, "The live provider processing limit was reached.");
    }
    const sources = reservation.document.segments.map(({ ordinal, text, page, paragraph }) => ({ ordinal, text, page, paragraph }));
    const { entries, profile } = provider ? await requestGrounded(provider, {
      system: resumePrompt, user: JSON.stringify({ blocks: sources }), schema: qualificationSchema,
      fixture: () => syntheticExtraction(checksum, sources),
    }, (output) => groundQualifications(output, sources), cancellation)
      : groundQualifications(qualificationSchema.parse(localQualifications(sources)), sources);
    if (!entries.length) throw new ResumeFailure("NO_QUALIFICATIONS");
    await db().$transaction(async (tx) => {
      const approval = await requireApproved(tx, workspaceId, scoped.campaignId);
      if (approval.id !== reservation.approval.id) throw new ResumeFailure("APPROVAL_CHANGED");
      const completed = await tx.resumeDocument.updateMany({
        where: { id, workspaceId, leaseId: lease, leaseUntil: { gt: new Date() } },
        data: { processing: "COMPLETED", leaseId: null, leaseUntil: null, processedAt: new Date() },
      });
      if (!completed.count) throw new ResumeFailure("INTERRUPTED");
      await tx.qualificationRun.create({ data: {
        workspaceId, campaignId: scoped.campaignId, candidateId: reservation.document.candidateId,
        documentId: id, setId: approval.id, status: "COMPLETED", purpose: "EXTRACTION", origin,
        model: provider?.model, completedAt: new Date(), extractionVersion, profile, qualifications: { create: entries },
      } });
      await tx.auditEvent.create({ data: {
        workspaceId, actorId, entityType: "ResumeDocument", entityId: id, action: "RESUME_PROCESSED", metadata: { provider: origin },
      } });
    });
  } catch (error) {
    await fail(workspaceId, actorId, id, lease, error);
  }
}

export function processingView(document: {
  processing: string; processingError: string | null; leaseUntil: Date | null; parserVersion: string | null; parseAttempts: number; extractAttempts: number;
}) {
  const expired = running.some((status) => status === document.processing) && Boolean(document.leaseUntil && document.leaseUntil <= new Date());
  const status = expired ? "FAILED" : document.processing;
  const error = expired ? "INTERRUPTED" : document.processingError;
  const stopped = status === "FAILED" || status === "REQUIRES_ATTENTION";
  return {
    status, error, retry: !stopped ? null : document.parserVersion
      ? (document.extractAttempts < 3 && !["FIXTURE_UNAVAILABLE", "LIVE_SYNTHETIC_ONLY"].includes(error ?? "") ? "process" as const : null)
      : (document.parseAttempts < 3 && !noParseRetry.has(error ?? "") ? "upload" as const : null),
  };
}
