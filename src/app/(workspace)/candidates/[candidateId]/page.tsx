import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/shared/presentation";
import { Badge, Card } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { requireWorkspace } from "@/lib/auth/session";
import { blindView, getCandidate } from "@/features/resumes/read-model";
import { CampaignError } from "@/features/campaigns/data";
import { ProfileView } from "@/features/resumes/profile-view";
import { ResumeControls } from "@/features/resumes/resume-controls";
import { resumeMessage, statuses } from "@/features/resumes/client-api";
import { candidateEvidence } from "@/features/evidence/read-model";

export const metadata = { title: "Candidate profile" };

export default async function CandidatePage({ params, searchParams }: {
  params: Promise<{ candidateId: string }>; searchParams: Promise<{ blind?: string }>;
}) {
  const session = await requireWorkspace();
  const { candidateId } = await params;
  if (!z.uuid().safeParse(candidateId).success) notFound();
  const blind = blindView(session.workspace.blindMode, (await searchParams).blind);
  const [candidate, evidence] = await Promise.all([
    getCandidate(session.workspace.id, candidateId, blind), candidateEvidence(session.workspace.id, candidateId),
  ]).catch((error: unknown) => {
    if (error instanceof CampaignError && error.status === 404) notFound();
    throw error;
  });
  return <div className="page-stack profile-workspace">
    <PageHeader title={candidate.alias} description={candidate.campaign} action={<div className="jd-actions">
      <Button asChild variant="outline"><Link href={`/candidates?blind=${blind ? "1" : "0"}`}>Candidate list</Link></Button>
      <Button asChild variant="outline"><Link href={`/interviews?campaignId=${evidence.campaignId}&candidateId=${candidate.id}`}>Prepare interview</Link></Button>
      <Button asChild variant="outline"><Link href={`/candidates/${candidate.id}?blind=${blind ? "0" : "1"}`}>
        {blind ? "Reveal contact details" : "Enable blind screening"}</Link></Button>
    </div>} />
    <Card className="content-card"><div className="section-heading"><div><h2>Resume status</h2>
      <p>{candidate.resume?.filename ?? "No resume available"} · {blind ? "Blind screening enabled" : "Contact details visible to your workspace"}</p></div>
      {candidate.resume && <Badge>{statuses[candidate.resume.status] ?? candidate.resume.status}</Badge>}</div>
      {candidate.resume?.error && <p className="jd-warning">{resumeMessage(candidate.resume.error)}</p>}
      {candidate.resume && <ResumeControls resume={candidate.resume} canDelete={session.role === "OWNER"} deletedTo="/candidates" />}
    </Card>
    <ProfileView candidate={candidate} evidence={evidence} />
  </div>;
}
