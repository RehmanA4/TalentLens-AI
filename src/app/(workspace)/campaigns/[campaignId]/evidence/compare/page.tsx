import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/shared/presentation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { requireWorkspace } from "@/lib/auth/session";
import { ownCampaign } from "@/features/campaigns/data";
import { candidateEvidence } from "@/features/evidence/read-model";
import { getCandidate } from "@/features/resumes/read-model";
import { EvidenceBadge } from "@/features/evidence/profile";
import { analysisLabels, sourceLabel } from "@/features/evidence/schema";

export default async function Page({ params, searchParams }: {
  params: Promise<{ campaignId: string }>; searchParams: Promise<{ candidate?: string | string[] }>;
}) {
  const { workspace } = await requireWorkspace();
  const { campaignId } = await params;
  if (!z.uuid().safeParse(campaignId).success) notFound();
  const { candidate } = await searchParams;
  const ids = z.array(z.uuid()).min(2).max(3).safeParse(Array.isArray(candidate) ? [...new Set(candidate)] : []);
  if (!ids.success) notFound();
  const campaign = await ownCampaign(workspace.id, campaignId);
  const snapshot = campaign?.requirementSets[0];
  if (!campaign || !snapshot || campaign.status !== "ACTIVE" || snapshot.jdRevision !== campaign.jdRevision) notFound();
  const candidates = await Promise.all(ids.data.map(async (id) => {
    const evidence = await candidateEvidence(workspace.id, id);
    if (evidence.campaignId !== campaignId) notFound();
    const detail = await getCandidate(workspace.id, id, true);
    return { evidence, qualifications: detail.qualifications };
  })).catch((error: unknown) => {
    if (typeof error === "object" && error !== null && "status" in error && error.status === 404) notFound();
    throw error;
  });
  const columns = [...snapshot.requirements].sort((a, b) => Number(b.priority === "REQUIRED") - Number(a.priority === "REQUIRED"));
  return <div className="page-stack"><PageHeader title="Compare candidates" description={`${campaign.title} · Requirement set ${snapshot.revision}`}
    action={<Button asChild variant="outline"><Link href={`/campaigns/${campaignId}/evidence`}>Back to evidence matrix</Link></Button>} />
    <Card className="content-card"><h2>Evidence by requirement</h2>
      <div className="evidence-scroll" tabIndex={0} role="region" aria-label="Scrollable candidate comparison">
        <table className="evidence-table evidence-compare"><caption className="sr-only">Selected candidates compared on the same requirements</caption>
          <thead><tr><th scope="col">Approved requirement</th>{candidates.map(({ evidence }) => <th scope="col" key={evidence.id}>
            <Link href={`/candidates/${evidence.id}?blind=1`}>{evidence.alias}</Link>
            <small>{analysisLabels[evidence.status]}{evidence.analysis ? evidence.analysis.provider === "fixture" ? " · Synthetic demo" : " · Live AI" : ""}</small>
          </th>)}</tr></thead>
          <tbody>{columns.map((item) => <tr key={item.id}><th scope="row">
            <small>{item.priority === "REQUIRED" ? "Required" : "Preferred"}</small>{item.title ?? item.description}
          </th>{candidates.map(({ evidence }) => {
            const row = evidence.status === "COMPLETED" && evidence.analysis?.setId === snapshot.id
              ? evidence.analysis.rows.find((result) => result.requirementId === item.id) : null;
            return <td key={evidence.id}>{row ? <>
              <EvidenceBadge status={row.status} />
              {row.excerpts.map(({ id, quote, segment }) => <blockquote key={id}>“{quote}” <small>{sourceLabel(segment)}</small></blockquote>)}
              {row.verification && <p className="muted">{row.verification}</p>}
              <Link href={`/candidates/${evidence.id}?blind=1#evidence-${row.id}`}>Review evidence</Link>
            </> : <span className="muted">Current evidence unavailable</span>}</td>;
          })}</tr>)}
          <tr><th scope="row">Documented qualifications</th>{candidates.map(({ evidence, qualifications }) => <td key={evidence.id}>
            {qualifications.length ? <ul className="jd-bullets">{qualifications.map((entry) => <li key={entry.id}>{entry.title ?? entry.description}</li>)}</ul>
              : <span className="muted">No extracted qualifications</span>}
          </td>)}</tr></tbody>
        </table>
      </div>
    </Card>
  </div>;
}
