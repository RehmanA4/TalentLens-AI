import { PageHeader } from "@/components/shared/presentation";
import { InterviewStudio } from "@/features/interviews/studio";
import { listInterviewKits } from "@/features/interviews/service";
import { stageLabels } from "@/features/interviews/pipeline-model";
import { campaignList } from "@/features/campaigns/data";
import { requireWorkspace } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { z } from "zod";

export const metadata = { title: "Interview Preparation" };

export default async function Page({ searchParams }: { searchParams: Promise<{ campaignId?: string; candidateId?: string; kitId?: string }> }) {
  const { workspace } = await requireWorkspace();
  const params = await searchParams;
  const campaigns = await campaignList(workspace.id);
  const selected = campaigns.find(item => item.id === params.campaignId) ?? campaigns.find(item => item.status === "ACTIVE") ?? campaigns[0];
  const candidates = selected ? await db().candidate.findMany({ where: { workspaceId: workspace.id, campaignId: selected.id },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, alias: true, stage: true } }) : [];
  const candidate = candidates.find(item => item.id === params.candidateId) ?? candidates.find(item => item.stage === "SHORTLISTED") ?? candidates[0];
  const kitId = z.uuid().safeParse(params.kitId).data;
  const view = candidate ? await listInterviewKits(workspace.id, candidate.id, kitId) : null;
  return <div className="page-stack">
    <PageHeader title="Interview Preparation" description="Build an interview kit from approved requirements and documented candidate evidence." />
    <InterviewStudio key={`${selected?.id}-${candidate?.id}-${kitId}`} initialKitId={kitId} campaigns={campaigns.map(({ id, title }) => ({ id, title }))}
      campaignId={selected?.id ?? ""} candidateId={candidate?.id ?? ""} view={view}
      candidates={candidates.map(item => ({ ...item, stage: stageLabels[item.stage] }))} />
  </div>;
}
