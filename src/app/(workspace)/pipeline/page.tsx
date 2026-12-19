import Link from "next/link";
import { z } from "zod";
import { requireWorkspace } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { PageHeader } from "@/components/shared/presentation";
import { Card, Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Recruitment Pipeline" };

export default async function Page({ searchParams }: { searchParams: Promise<{ campaignId?: string }> }) {
  const { workspace } = await requireWorkspace();
  const { campaignId } = await searchParams;
  const selected = z.uuid().safeParse(campaignId);
  const campaigns = await db().hiringCampaign.findMany({
    where: { workspaceId: workspace.id }, select: { id: true, title: true }, orderBy: { title: "asc" },
  });
  const campaign = selected.success ? campaigns.find(({ id }) => id === selected.data) : null;
  const candidates = await db().candidate.findMany({
    where: { workspaceId: workspace.id, campaignId: campaign?.id, stage: "SHORTLISTED" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, alias: true, review: true, campaign: { select: { title: true } } },
  });
  return <div className="page-stack">
    <PageHeader title="Recruitment Pipeline" description={campaign?.title ?? "Recruiter-controlled shortlist across campaigns."} />
    <Card className="content-card"><h2>Campaigns</h2><div className="jd-actions">
      <Button asChild variant={campaign ? "outline" : "primary"}><Link href="/pipeline">All campaigns</Link></Button>
      {campaigns.map(({ id, title }) => <Button asChild key={id} variant={campaign?.id === id ? "primary" : "outline"}>
        <Link href={`/pipeline?campaignId=${id}`}>{title}</Link>
      </Button>)}
    </div></Card>
    <Card className="content-card"><h2>Shortlisted candidates</h2>
      {candidates.length ? <ul className="resume-documents">{candidates.map((item) => <li key={item.id} className="jd-criterion">
        <div className="section-heading"><div><Link href={`/candidates/${item.id}?blind=1`}>{item.alias}</Link><p>{item.campaign.title}</p></div>
          <Badge>{item.review === "REVIEWED" ? "Reviewed" : "Review pending"}</Badge></div>
      </li>)}</ul> : <p className="muted">Candidates will appear here after a recruiter manually shortlists them.</p>}
      {campaign && <div className="evidence-spaced"><Button asChild variant="outline"><Link href={`/campaigns/${campaign.id}/evidence`}>Open campaign evidence</Link></Button></div>}
    </Card>
  </div>;
}
