import { PageHeader } from "@/components/shared/presentation";
import { requireWorkspace } from "@/lib/auth/session";
import { campaignList } from "@/features/campaigns/data";
import { studioCampaign } from "@/features/job-postings/service";
import { PostingStudio } from "@/features/job-postings/studio";
import { platform } from "@/features/job-postings/model";
import { z } from "zod";

export const metadata = { title: "Job Posting Studio" };

export default async function Page({ searchParams }: { searchParams: Promise<{ campaignId?: string; postingId?: string; channel?: string }> }) {
  const { workspace } = await requireWorkspace();
  const choices = await campaignList(workspace.id);
  const params = await searchParams;
  const selected = choices.find(item => item.id === params.campaignId) ?? choices.find(item => item.status === "ACTIVE") ?? choices[0];
  const postingId = z.uuid().safeParse(params.postingId).data;
  const channel = platform.safeParse(params.channel).data;
  const campaign = selected ? await studioCampaign(workspace.id, selected.id, postingId) : null;
  return <div className="page-stack">
    <PageHeader title="Job Posting Studio" description="Turn approved campaign requirements into a draft advertisement and choose where to share it." />
    <PostingStudio key={`${selected?.id}-${postingId}-${channel}`} campaign={campaign} initialId={postingId}
      initialChannel={channel} choices={choices.map(({ id, title }) => ({ id, title }))} />
  </div>;
}
