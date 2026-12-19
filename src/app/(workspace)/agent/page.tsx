import { PageHeader } from "@/components/shared/presentation";
import { campaignList } from "@/features/campaigns/data";
import { agentWorkspace } from "@/features/agent/service";
import { AgentWorkspace } from "@/features/agent/workspace";
import { requireWorkspace } from "@/lib/auth/session";

export const metadata = { title: "Agent Command Center" };
export default async function Page({ searchParams }: { searchParams: Promise<{ campaignId?: string }> }) {
  const { workspace } = await requireWorkspace();
  const { campaignId } = await searchParams;
  const campaigns = await campaignList(workspace.id);
  const selected = campaigns.find(item => item.id === campaignId) ?? campaigns.find(item => item.status === "ACTIVE") ?? campaigns[0];
  return <div className="page-stack">
    <PageHeader title="Agent Command Center" description="Plan campaign work, approve its scope, and inspect the results of each tool." />
    <AgentWorkspace key={selected?.id ?? "none"} campaignId={selected?.id ?? ""}
      campaigns={campaigns.map(({ id, title }) => ({ id, title }))} data={selected ? await agentWorkspace(workspace.id, selected.id) : null} />
  </div>;
}
