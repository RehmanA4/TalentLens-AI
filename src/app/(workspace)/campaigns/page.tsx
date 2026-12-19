import Link from "next/link";
import { BriefcaseBusiness, Plus } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/shared/presentation";
import { Button } from "@/components/ui/button";
import { Badge, Card, Table } from "@/components/ui/primitives";
import { requireWorkspace } from "@/lib/auth/session";
import { campaignList } from "@/features/campaigns/data";

export const metadata = { title: "Hiring Campaigns" };

export default async function CampaignsPage() {
  const { workspace } = await requireWorkspace();
  const campaigns = await campaignList(workspace.id);
  return <div className="page-stack">
    <PageHeader title="Hiring Campaigns" description="Manage roles and approve the requirements used in candidate review."
      action={<Button asChild><Link href="/campaigns/new"><Plus size={17} /> Create campaign</Link></Button>} />
    <Card>{campaigns.length ? <Table><thead><tr><th scope="col">Role</th><th scope="col">Department</th><th scope="col">Location</th><th scope="col">Status</th></tr></thead>
      <tbody>{campaigns.map((campaign) => <tr key={campaign.id}><td><Link className="text-link" href={`/campaigns/${campaign.id}`}>{campaign.title}</Link><small>{campaign.company}</small></td>
        <td>{campaign.department}</td><td>{campaign.location}</td><td><Badge>{campaign.status.toLowerCase()}</Badge></td></tr>)}</tbody>
    </Table> : <EmptyState icon={BriefcaseBusiness} title="No hiring campaigns yet" description="Create your first campaign to define the role and its requirements."
      action={<Button asChild variant="outline"><Link href="/campaigns/new">Create first campaign</Link></Button>} />}</Card>
  </div>;
}
