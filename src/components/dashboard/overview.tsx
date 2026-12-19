import Link from "next/link";
import { ArrowRight, BriefcaseBusiness, ClipboardCheck, FileText, Plus, Star, Activity, Check } from "lucide-react";
import { Card, Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/shared/presentation";

type Campaign = { id: string; title: string; company: string; status: string };
type ActivityItem = { id: string; action: string; title: string; date: string };

const metrics = [
  { label: "Hiring campaigns", icon: BriefcaseBusiness, tone: "indigo" },
  { label: "Resumes uploaded", icon: FileText, tone: "blue" },
  { label: "Candidates reviewed", icon: ClipboardCheck, tone: "teal" },
  { label: "Manually shortlisted", icon: Star, tone: "amber" },
] as const;
const steps = [
  "Create a hiring campaign", "Add a job description", "Review and approve requirements",
  "Upload resumes", "Review candidate evidence", "Prepare interviews and job postings",
];

export function Overview({ name, counts, campaigns, activity, approved, milestones }: {
  name: string; counts: [number, number, number, number]; campaigns: Campaign[]; activity: ActivityItem[]; approved: boolean; milestones?: boolean[];
}) {
  const done = milestones ?? [counts[0] > 0, false, approved, counts[1] > 0, false, false];
  const completed = done.filter(Boolean).length;
  return <div className="page-stack">
    <PageHeader title={`Welcome, ${name.trim().split(/\s+/)[0]}`} description="Track campaigns, candidate reviews, and recruitment activity."
      action={<div className="jd-actions"><Button asChild variant="outline"><Link href="/agent">Open Agent Command Center</Link></Button>
        <Button asChild><Link href="/campaigns/new"><Plus size={18} aria-hidden /> Create campaign</Link></Button></div>} />
    <section aria-label="Workspace overview" className="metric-grid">
      {metrics.map(({ label, icon: Icon, tone }, index) => <Card className="metric-card" key={label}>
        <div className={`metric-icon ${tone}`}><Icon size={19} aria-hidden /></div>
        <div className="metric-number">{counts[index]}</div><p>{label}</p>
      </Card>)}
    </section>
    <div className="dashboard-grid">
      <div className="dashboard-column">
        <Card><div className="section-heading dashboard-heading"><div><h2>Recent campaigns</h2><p>Roles your workspace is hiring for.</p></div>
          <Link className="text-link section-link" href="/campaigns">View campaigns <ArrowRight size={15} aria-hidden /></Link>
        </div>
          {campaigns.length ? <ul className="campaign-preview">{campaigns.map((campaign) => <li key={campaign.id}>
            <Link href={`/campaigns/${campaign.id}`} className="text-link">{campaign.title}<small>{campaign.company}</small></Link>
            <Badge>{campaign.status.toLowerCase()}</Badge>
          </li>)}</ul> :
            <EmptyState icon={BriefcaseBusiness} title="No hiring campaigns yet" description="Create a campaign to organize your first role and its review criteria."
              action={<Button asChild variant="outline"><Link href="/campaigns/new"><Plus size={16} aria-hidden /> Create first campaign</Link></Button>} />}
        </Card>
        <Card><div className="section-heading dashboard-heading"><div><h2>Recruitment activity</h2><p>Recent changes in this workspace.</p></div></div>
          {activity.length ? <ul className="activity-list">{activity.map((item) => <li key={item.id}>
            <Activity size={17} aria-hidden /><div><strong>{item.action}</strong><small>{item.title}</small></div><time>{item.date}</time>
          </li>)}</ul> : <EmptyState icon={Activity} title="No activity yet" description="Campaign creation and requirement approvals will appear here." />}
        </Card>
      </div>
      <Card className="onboarding-card"><div className="section-heading"><div><h2>Getting started</h2><p>Set up your recruitment workflow.</p></div></div>
        <div className="progress-label"><span>Workspace setup</span><span>{completed} of {steps.length}</span></div>
        <progress value={completed} max={steps.length} aria-label="Workspace setup progress" />
        <ol className="onboarding-steps">{steps.map((step, index) => <li key={step}>
          <span className={done[index] ? "step-done" : ""} aria-hidden>{done[index] ? <Check size={15} /> : index + 1}</span>{step}
        </li>)}</ol>
        <div className="onboarding-footer"><Link className="text-link section-link" href={counts[0] ? "/campaigns" : "/campaigns/new"}>
          {counts[0] ? "Open hiring campaigns" : "Start with a campaign"}<ArrowRight size={16} aria-hidden />
        </Link></div>
      </Card>
    </div>
  </div>;
}
