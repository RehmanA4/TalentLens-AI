import Link from "next/link";
import { UsersRound } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/shared/presentation";
import { Badge, Card, Input, Select } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { requireWorkspace } from "@/lib/auth/session";
import { blindView, campaignChoices, candidateFilter, listCandidates } from "@/features/resumes/read-model";
import { statuses } from "@/features/resumes/client-api";
import { ResumeControls } from "@/features/resumes/resume-controls";

export const metadata = { title: "Candidates" };

export default async function CandidatesPage({ searchParams }: {
  searchParams: Promise<{ campaignId?: string; q?: string; status?: string; page?: string; blind?: string }>;
}) {
  const { workspace, role } = await requireWorkspace();
  const requested = await searchParams;
  const campaigns = await campaignChoices(workspace.id);
  const parsed = candidateFilter.safeParse({ ...requested, campaignId: campaigns.some(({ id }) => id === requested.campaignId) ? requested.campaignId : undefined,
    status: requested.status || undefined });
  const filter = parsed.success ? parsed.data : candidateFilter.parse({});
  const blind = blindView(workspace.blindMode, requested.blind);
  const { items, pages, page } = await listCandidates(workspace.id, filter, blind);
  function href(next: number, hidden = blind) {
    const query = new URLSearchParams({ page: String(next), blind: hidden ? "1" : "0" });
    if (filter.q) query.set("q", filter.q);
    if (filter.campaignId) query.set("campaignId", filter.campaignId);
    if (filter.status) query.set("status", filter.status);
    return `/candidates?${query}`;
  }
  return <div className="page-stack profile-workspace">
    <PageHeader title="Candidates" description="Inspect documented qualifications and resume evidence by campaign."
      action={<div className="jd-actions"><Button asChild variant="outline"><Link href={href(1, !blind)}>
        {blind ? "Reveal filenames" : "Enable blind screening"}</Link></Button>
        <Button asChild><Link href={filter.campaignId ? `/resumes?campaignId=${filter.campaignId}` : "/resumes"}>Upload resumes</Link></Button></div>} />
    <Card className="content-card"><h2>Candidate directory</h2>
      <form action="/candidates" className="candidate-filters">
        <input type="hidden" name="blind" value={blind ? "1" : "0"} />
        <label>Search candidates<Input name="q" defaultValue={filter.q} placeholder={blind ? "Candidate ID, title, or campaign" : "Candidate ID, title, campaign, or filename"} maxLength={120} /></label>
        <label>Campaign<Select name="campaignId" defaultValue={filter.campaignId ?? ""}>
          <option value="">All campaigns</option>{campaigns.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</Select></label>
        <label>Processing status<Select name="status" defaultValue={filter.status ?? ""}>
          <option value="">All statuses</option>{Object.entries(statuses).filter(([key]) => key !== "PROCESSING").map(([key, label]) => <option key={key} value={key}>{label}</option>)}</Select></label>
        <Button type="submit" variant="outline">Apply filters</Button>
      </form>
      {!items.length && <EmptyState icon={UsersRound} title="No candidates match this view" description="Upload resumes or adjust the filters." />}
      <div className="resume-documents">{items.map((item) => <article className="jd-criterion candidate-row" key={item.id}>
        <div><h3><Link className="text-link" href={`/candidates/${item.id}?blind=${blind ? "1" : "0"}`}>{item.alias}</Link></h3>
          <p>{item.title ?? "Professional title not documented"}</p><p className="muted">{item.campaign}</p></div>
        <div><p>{item.resume?.filename ?? "No resume"}</p><p className="muted">{item.qualifications} qualifications · {item.createdAt.slice(0, 10)}</p>
          {item.resume && <Badge>{statuses[item.resume.status] ?? item.resume.status}</Badge>}</div>
        <div><Link className="text-link" href={`/candidates/${item.id}?blind=${blind ? "1" : "0"}`}>View profile</Link>
          {item.resume && <ResumeControls resume={item.resume} canDelete={role === "OWNER"} />}</div>
      </article>)}</div>
      {pages > 1 && <nav className="jd-actions jd-notice" aria-label="Candidate pages">
        {page > 1 && <Button asChild variant="outline"><Link href={href(page - 1)}>Previous</Link></Button>}
        <span>Page {page} of {pages}</span>
        {page < pages && <Button asChild variant="outline"><Link href={href(page + 1)}>Next</Link></Button>}
      </nav>}
    </Card>
  </div>;
}
