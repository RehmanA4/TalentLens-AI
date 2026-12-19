import { notFound } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { requireWorkspace } from "@/lib/auth/session";
import { ownCampaign } from "@/features/campaigns/data";
import { CreationNotice } from "@/features/campaigns/creation-notice";
import { PageHeader } from "@/components/shared/presentation";
import { Badge, Card } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { JdEditor } from "@/features/campaigns/jd-editor";
import { AnalysisPanel } from "@/features/campaigns/analysis-panel";
import { ApprovedPanel, ReviewPanel, type RequirementView } from "@/features/campaigns/review-panel";
import { currentDraft } from "@/features/campaigns/requirement-review";
import { analysisSnapshot } from "@/features/campaigns/jd-analysis";
import { persistedAnalysisSchema } from "@/features/campaigns/jd-schema";
import { readEnv } from "@/lib/env";
import { providerConfiguration } from "@/lib/ai/provider";
import { db } from "@/lib/db/client";

export default async function CampaignDetails({ params }: { params: Promise<{ campaignId: string }> }) {
  const { campaignId } = await params;
  if (!z.uuid().safeParse(campaignId).success) notFound();
  const { workspace, role } = await requireWorkspace();
  const campaign = await ownCampaign(workspace.id, campaignId);
  if (!campaign) notFound();
  const approved = campaign.requirementSets[0];
  const [draft, analysis] = await Promise.all([
    currentDraft(db(), workspace.id, campaignId, campaign.jdRevision),
    analysisSnapshot(workspace.id, campaignId, campaign.jdRevision),
  ]);
  const kind = readEnv().AI_PROVIDER;
  let configured = true;
  try { providerConfiguration(); } catch { configured = false; }
  const result = persistedAnalysisSchema.safeParse(analysis?.result);
  const mapRequirement = (item: typeof approved.requirements[number]): RequirementView => ({
    id: item.id, title: item.title, description: item.description, category: item.category, priority: item.priority,
    origin: item.origin, sourceExcerpt: item.sourceExcerpt, sourceLine: item.sourceLine, clarification: item.clarification, reviewed: Boolean(item.reviewedAt),
  });
  const ready = campaign.status === "ACTIVE" && approved?.jdRevision === campaign.jdRevision;
  const label = kind === "fixture" ? "Synthetic demo · works with the sample description" : kind === "gemini" ? "Live provider · Gemini" : "Live provider · OpenAI-compatible";
  const { id, title, company, department, location, employmentType, jobDescription, jdRevision, status } = campaign;
  const editorCampaign = { id, title, company, department, location, employmentType, jobDescription, jdRevision, status, updatedAt: campaign.updatedAt.toISOString() };
  return <div className="page-stack jd-workspace"><CreationNotice />
    <PageHeader title={campaign.title} description={`${campaign.company} · ${campaign.department} · ${campaign.location} · ${campaign.employmentType.toLowerCase().replaceAll("_", "-")}`}
      action={<div className="jd-tags"><Badge>{campaign.status === "CLOSED" ? "Archived" : campaign.status.toLowerCase()}</Badge>
        <Badge>{ready ? "Requirements approved" : approved ? "Previous approval" : "Awaiting approval"}</Badge></div>} />
    <JdEditor key={editorCampaign.updatedAt} campaign={editorCampaign}
      analysis={analysis} provider={{ label, configured, fixture: kind === "fixture" }} canDelete={role === "OWNER"} />
    <AnalysisPanel analysis={analysis} />
    <ReviewPanel campaignId={campaignId} jdRevision={campaign.jdRevision}
      draft={draft ? { id: draft.id, version: draft.version, sourceProvider: draft.sourceProvider, requirements: draft.requirements.map(mapRequirement) } : null}
      archived={campaign.status === "CLOSED"}
      availableAnalysis={analysis?.status === "COMPLETED" && result.success && result.data.requirements.length ? analysis.id : null} />
    {approved && <ApprovedPanel approved={{ ...approved, requirements: approved.requirements.map(mapRequirement) }}
      revision={campaign.jdRevision} ready={ready} campaignId={campaignId} />}
    {ready && <div><Button asChild variant="outline"><Link href={`/job-postings?campaignId=${campaignId}`}>Open Job Posting Studio</Link></Button></div>}
    <Card className="content-card"><div className="section-heading">
      <div><h2>Candidate evidence</h2><p>Run batch analysis, compare source-backed results and review the shortlist.</p></div>
      <Button asChild variant="outline"><Link href={`/campaigns/${campaignId}/evidence`}>Open evidence workspace</Link></Button>
    </div></Card>
  </div>;
}
