import { notFound } from "next/navigation";
import { z } from "zod";
import { requireWorkspace } from "@/lib/auth/session";
import { ownCampaign } from "@/features/campaigns/data";
import { ApprovalForm } from "@/features/campaigns/forms";
import { CreationNotice } from "@/features/campaigns/creation-notice";
import { PageHeader } from "@/components/shared/presentation";
import { Badge, Card } from "@/components/ui/primitives";

export default async function CampaignDetails({ params }: { params: Promise<{ campaignId: string }> }) {
  const { campaignId } = await params;
  if (!z.uuid().safeParse(campaignId).success) notFound();
  const { workspace } = await requireWorkspace();
  const campaign = await ownCampaign(workspace.id, campaignId);
  if (!campaign) notFound();
  const approved = campaign.requirementSets[0];
  return <div className="page-stack"><CreationNotice /><PageHeader title={campaign.title} description={`${campaign.company} · ${campaign.department} · ${campaign.location}`} />
    <Card className="content-card"><div className="section-heading"><h2>Job description</h2><Badge>{campaign.status.toLowerCase()}</Badge></div>
      <p className="preformatted">{campaign.jobDescription}</p>
    </Card>
    <Card className="content-card form-card"><h2>{approved ? "Approved requirements" : "Review and approve requirements"}</h2>
      {approved ? <ul className="requirement-list">{approved.requirements.map((item) => <li key={item.id}><p>{item.description}</p><Badge>{item.priority.toLowerCase()}</Badge></li>)}</ul> : <ApprovalForm campaignId={campaignId} />}
    </Card>
  </div>;
}
