import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/shared/presentation";
import { Button } from "@/components/ui/button";
import { requireWorkspace } from "@/lib/auth/session";
import { CampaignError } from "@/features/campaigns/data";
import { campaignEvidence } from "@/features/evidence/read-model";
import { EvidenceWorkspace } from "@/features/evidence/workspace";

export default async function Page({ params }: { params: Promise<{ campaignId: string }> }) {
  const { workspace } = await requireWorkspace();
  const { campaignId } = await params;
  if (!z.uuid().safeParse(campaignId).success) notFound();
  const view = await campaignEvidence(workspace.id, campaignId).catch((error: unknown) => {
    if (error instanceof CampaignError && error.status === 404) notFound();
    throw error;
  });
  return <div className="page-stack"><PageHeader title="Candidate evidence" description={view.title}
    action={<Button asChild variant="outline"><Link href={`/campaigns/${campaignId}`}>Campaign details</Link></Button>} />
    <EvidenceWorkspace view={view} />
  </div>;
}
