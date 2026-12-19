import { PageHeader } from "@/components/shared/presentation";
import { requireWorkspace } from "@/lib/auth/session";
import { campaignList } from "@/features/campaigns/data";
import { studioCampaign } from "@/features/job-postings/service";
import { PostingStudio } from "@/features/job-postings/studio";

export const metadata = { title: "Job Posting Studio" };

export default async function Page({ searchParams }: { searchParams: Promise<{ campaignId?: string }> }) {
  const { workspace } = await requireWorkspace();
  const choices = await campaignList(workspace.id);
  const requested = (await searchParams).campaignId;
  const selected = choices.find(item => item.id === requested) ?? choices.find(item => item.status === "ACTIVE") ?? choices[0];
  const campaign = selected ? await studioCampaign(workspace.id, selected.id) : null;
  return <div className="page-stack">
    <PageHeader title="Job Posting Studio" description="Turn approved campaign requirements into a draft advertisement and choose where to share it." />
    <PostingStudio key={selected?.id ?? "empty"} campaign={campaign} choices={choices.map(({ id, title }) => ({ id, title }))} />
  </div>;
}
