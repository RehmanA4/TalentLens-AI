"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge, Card, Textarea } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlays";
import { callApi, resumeMessage } from "@/features/resumes/client-api";
import { analysisLabels, evidenceLabels, sourceLabel } from "./schema";
import type { candidateEvidence } from "./read-model";

export type CandidateEvidence = Awaited<ReturnType<typeof candidateEvidence>>;

export function EvidenceBadge({ status }: { status: keyof typeof evidenceLabels }) {
  return <span className={`evidence-badge evidence-${status.toLowerCase()}`}>{evidenceLabels[status]}</span>;
}

export function EvidenceProfile({ initial, inspect }: {
  initial: CandidateEvidence; inspect: (ordinal: number, quote: string) => void;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [notes, setNotes] = useState(initial.reviewNotes ?? "");
  const [decision, setDecision] = useState(initial.decisionNotes ?? "");
  const [error, setError] = useState("");
  const { analysis, status } = initial;
  const current = status === "COMPLETED";
  const allowRun = initial.eligible && status !== "ANALYSING" && !current;
  const shortlisted = initial.stage === "SHORTLISTED";
  const endpoint = `/api/v1/candidates/${initial.id}/evidence`;
  async function change(input?: Record<string, unknown>) {
    setPending(true);
    setError("");
    try {
      await callApi(endpoint, input ? {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ runId: analysis?.id, ...input }),
      } : { method: "POST" });
      toast.success(input ? "Recruiter review saved" : "Evidence analysis complete");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The action could not be completed.");
    } finally {
      router.refresh();
      setPending(false);
    }
  }
  return <section className="page-stack" aria-label="Candidate requirement evidence">
    <Card className="content-card">
      <div className="section-heading"><div><h2>Requirement evidence</h2>
        <p>Review what the resume documents against the approved campaign requirements.</p></div>
        <Badge>{analysisLabels[status]}</Badge></div>
      <div className="jd-tags evidence-spaced">
        <Badge>{initial.stage.toLowerCase().replaceAll("_", " ")}</Badge>
        <Badge>{initial.reviewedCurrent ? "Review completed" : initial.review === "REVIEWED" ? "Previously reviewed" : "Review pending"}</Badge>
        {analysis && <Badge>{analysis.provider === "fixture" ? "Synthetic demo evidence" : analysis.provider === "local_synthetic" ? "Local synthetic evidence" : "Live AI evidence"}</Badge>}
      </div>
      {analysis && <p className="muted evidence-spaced">Requirement set {analysis.revision}{analysis.model ? ` · ${analysis.model}` : ""}</p>}
      {status === "STALE" && <p className="jd-warning">These results are historical. Analyse again after approving the current requirements.</p>}
      {status === "FAILED" && analysis?.error && <p className="jd-warning">{resumeMessage(analysis.error)}</p>}
      {!initial.eligible && <p className="muted evidence-spaced">An approved current requirement set and a processed resume are needed to run analysis.</p>}
      {error && <p role="alert" className="jd-warning">{error}</p>}
      {pending && <p role="status" className="muted evidence-spaced">Request in progress…</p>}
      <div className="jd-actions evidence-spaced">
        {allowRun && <Button disabled={pending} onClick={() => void change()}>{status === "FAILED" ? "Retry evidence analysis" : status === "STALE" ? "Reanalyse evidence" : "Analyse requirements"}</Button>}
        {status === "ANALYSING" && <Button variant="outline" onClick={() => router.refresh()}>Refresh analysis</Button>}
        <Button asChild variant="outline"><Link href={`/campaigns/${initial.campaignId}/evidence`}>Campaign evidence matrix</Link></Button>
      </div>
      {analysis?.rows.length ? <div className="jd-tags evidence-spaced">
        {Object.entries(evidenceLabels).map(([key, value]) => <Badge key={key}>{value} · {analysis.rows.filter((row) => row.status === key).length}</Badge>)}
      </div> : null}
      <p className="muted evidence-spaced">Missing documentation leaves the qualification unknown. Confirm the scope and interpretation during recruiter review.</p>
    </Card>
    {analysis?.rows.map((row) => <Card className="content-card evidence-criterion" key={row.id}>
      <article id={`evidence-${row.id}`}>
        <div className="section-heading"><div><h3>{row.requirement.title ?? row.requirement.description}</h3>
          <p>{row.requirement.priority === "REQUIRED" ? "Required" : "Preferred"} · {row.requirement.category.toLowerCase().replaceAll("_", " ")}</p></div>
          <EvidenceBadge status={row.status} /></div>
        {row.requirement.title && <p className="evidence-spaced">{row.requirement.description}</p>}
        <p className="muted evidence-spaced">{row.explanation}</p>
        {row.verification && <p className="jd-warning">{row.verification}</p>}
        {row.excerpts.map((item) => <div className="jd-criterion evidence-spaced" key={item.id}>
          <blockquote>“{item.quote}” <small>{sourceLabel(item.segment)}</small></blockquote>
          <div><Button variant="outline" onClick={() => inspect(item.segment.ordinal, item.quote)}>View evidence source</Button></div>
        </div>)}
        {current && <div className="jd-actions evidence-spaced">
          <Button variant="outline" disabled={pending} aria-pressed={row.reviewed} onClick={() => void change({
            action: "criterion", evidenceId: row.id, reviewed: !row.reviewed, flagged: row.flagged,
          })}>{row.reviewed ? "Reviewed" : "Mark requirement reviewed"}</Button>
          <Button variant="outline" disabled={pending} aria-pressed={row.flagged} onClick={() => void change({
            action: "criterion", evidenceId: row.id, reviewed: row.reviewed, flagged: !row.flagged,
          })}>{row.flagged ? "Clarification flagged" : "Flag for clarification"}</Button>
        </div>}
      </article>
    </Card>)}
    {(current || shortlisted || initial.reviewNotes || initial.decisionNotes) && <Card className="content-card">
      <h2>Recruiter review</h2>
      <div className="evidence-form evidence-spaced">
        <label>Review notes<Textarea value={notes} disabled={!current || pending} onChange={(event) => setNotes(event.target.value)} maxLength={2000} /></label>
        {current && <div className="jd-actions">
          <Button variant="outline" disabled={pending} onClick={() => void change({ action: "review", notes, completed: initial.reviewedCurrent })}>Save notes</Button>
          <Button disabled={pending} onClick={() => void change({ action: "review", notes, completed: !initial.reviewedCurrent })}>
            {initial.reviewedCurrent ? "Reopen review" : "Complete candidate review"}</Button>
        </div>}
        <label>Shortlist decision notes <span className="muted">(optional)</span><Textarea value={decision}
          disabled={pending || (!current && !shortlisted)} onChange={(event) => setDecision(event.target.value)} maxLength={2000} /></label>
        {((shortlisted && analysis) || (current && ["UPLOADED", "UNDER_REVIEW"].includes(initial.stage))) && <div>
          <ConfirmDialog title={shortlisted ? "Undo shortlist" : "Shortlist candidate"}
            detail={shortlisted ? "Move this candidate to Under Review." : "Move this candidate to Shortlisted and record your decision."}
            action={() => change({ action: "shortlist", selected: !shortlisted, notes: decision })} disabled={pending} />
        </div>}
      </div>
    </Card>}
  </section>;
}
