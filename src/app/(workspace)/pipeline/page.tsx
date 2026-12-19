import { requireWorkspace } from "@/lib/auth/session";
import { PageHeader } from "@/components/shared/presentation";
import { campaignList } from "@/features/campaigns/data";
import { getCampaignPipeline } from "@/features/interviews/pipeline-service";
import { PipelineBoard } from "@/features/interviews/pipeline";

export const metadata = { title: "Recruitment Pipeline" };

export default async function Page({ searchParams }: { searchParams: Promise<{ campaignId?: string }> }) {
  const { workspace } = await requireWorkspace();
  const { campaignId } = await searchParams;
  const campaigns = await campaignList(workspace.id);
  const selected = campaigns.find(item => item.id === campaignId) ?? campaigns.find(item => item.status === "ACTIVE") ?? campaigns[0];
  const view = selected ? await getCampaignPipeline(workspace.id, selected.id) : null;
  return <div className="page-stack">
    <PageHeader title="Recruitment Pipeline" description="Track recruiter-controlled stage changes, interview plans and feedback." />
    <PipelineBoard key={selected?.id ?? "empty"} campaigns={campaigns.map(({ id, title }) => ({ id, title }))} view={view} />
  </div>;
}
