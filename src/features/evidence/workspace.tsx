"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, Input, Select } from "@/components/ui/primitives";
import { callApi, waitForSlot } from "@/features/resumes/client-api";
import { analysisLabels, evidenceLabels } from "./schema";
import { EvidenceBadge } from "./profile";
import type { campaignEvidence } from "./read-model";

type CampaignEvidence = Awaited<ReturnType<typeof campaignEvidence>>;
const stages = ["UPLOADED", "UNDER_REVIEW", "SHORTLISTED", "INTERVIEW", "HIRED", "NOT_PROCEEDING"];
function label(value: string) { return value.toLowerCase().replaceAll("_", " "); }

export function EvidenceWorkspace({ view }: { view: CampaignEvidence }) {
  const router = useRouter();
  const stop = useRef(false);
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState({ total: 0, completed: 0, failed: 0 });
  const [selected, setSelected] = useState<string[]>([]);
  const [requirements, setRequirements] = useState<string[]>([]);
  const [analysis, setAnalysis] = useState("");
  const [stage, setStage] = useState("");
  const [review, setReview] = useState("");
  const [skill, setSkill] = useState("");
  const [evidence, setEvidence] = useState("");
  const columns = [...view.requirements].sort((a, b) => Number(b.priority === "REQUIRED") - Number(a.priority === "REQUIRED"));
  const rows = view.candidates.filter((candidate) =>
    (!analysis || candidate.status === analysis) && (!stage || candidate.stage === stage) && (!review || candidate.review === review) &&
    (!skill.trim() || candidate.skills.some(({ description, title }) => `${title} ${description}`.toLowerCase().includes(skill.trim().toLowerCase()))) &&
    (!evidence || requirements.every((id) => candidate.evidence.some((item) => item.requirementId === id && item.status === evidence))));
  const candidatesAvailable = view.candidates.some(({ processed, status }) => processed && !["COMPLETED", "ANALYSING"].includes(status));
  const changeMembership = (values: string[], id: string) => values.includes(id) ? values.filter((value) => value !== id) : [...values, id];
  function reset() { setAnalysis(""); setReview(""); setStage(""); setSkill(""); setRequirements([]); setEvidence(""); }
  async function run(candidateIds?: string[]) {
    setRunning(true); setStopping(false); stop.current = false; setError("");
    setProgress({ total: 0, completed: 0, failed: 0 });
    try {
      const batch = await callApi<{ candidateIds: string[]; concurrency: number }>(`/api/v1/campaigns/${view.id}/analyse-candidates`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ candidateIds }),
      });
      setProgress({ total: batch.candidateIds.length, completed: 0, failed: 0 });
      if (!batch.candidateIds.length) toast.info("No selected candidates are currently eligible");
      let next = 0;
      async function worker() {
        while (!stop.current && next < batch.candidateIds.length) {
          const id = batch.candidateIds[next++];
          try {
            await waitForSlot(() => callApi(`/api/v1/candidates/${id}/evidence`, { method: "POST" }));
            setProgress((prior) => ({ ...prior, completed: prior.completed + 1 }));
          } catch (cause) {
            setProgress((prior) => ({ ...prior, failed: prior.failed + 1 }));
            setError(cause instanceof Error ? cause.message : "An evidence request failed.");
          }
          router.refresh();
        }
      }
      await Promise.all(Array.from({ length: batch.concurrency }, worker));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The evidence batch could not start.");
    } finally {
      setRunning(false);
      router.refresh();
    }
  }
  return <div className="page-stack">
    <Card className="content-card">
      <div className="section-heading"><div><h2>Recruitment activity</h2><p>Review progress in this campaign.</p></div></div>
      <dl className="evidence-metrics">{Object.entries(view.counts).map(([key, count]) =>
        <div key={key}><dt>{key}</dt><dd>{count}</dd></div>)}</dl>
      <div className="jd-actions evidence-spaced">
        <Button asChild variant="outline"><Link href={`/resumes?campaignId=${view.id}`}>Upload more resumes</Link></Button>
        <Button asChild variant="outline"><Link href={`/pipeline?campaignId=${view.id}`}>Open recruitment pipeline</Link></Button>
        <Button disabled={!view.currentId || !candidatesAvailable || running} onClick={() => void run()}>Analyse eligible candidates</Button>
        {running && <Button variant="outline" disabled={stopping} onClick={() => { stop.current = true; setStopping(true); }}>Stop pending analyses</Button>}
        <Button variant="outline" onClick={() => router.refresh()}>Refresh statuses</Button>
      </div>
      {(running || progress.total > 0) && <p role="status" className="muted evidence-spaced">
        {progress.completed} completed · {progress.failed} failed · {progress.total - progress.completed - progress.failed} {stopping ? "unfinished" : "remaining"}
      </p>}
      {error && <p role="alert" className="jd-warning">{error}</p>}
      {!view.currentId && <p className="jd-warning">Approve requirements for the current job description before starting analysis.</p>}
    </Card>
    <Card className="content-card">
      <div className="section-heading"><div><h2>Evidence matrix</h2><p>
        {view.currentId ? `Approved requirement set ${view.revision}. Candidate rows follow upload order.` : "No current approved criteria."}
      </p></div></div>
      <div className="evidence-filters evidence-spaced">
        <label>Analysis status<Select value={analysis} onChange={(event) => setAnalysis(event.target.value)}>
          <option value="">Any analysis status</option>{Object.entries(analysisLabels).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
        </Select></label>
        <label>Review status<Select value={review} onChange={(event) => setReview(event.target.value)}>
          <option value="">Any review status</option><option value="PENDING">Pending</option><option value="REVIEWED">Reviewed</option>
        </Select></label>
        <label>Recruitment stage<Select value={stage} onChange={(event) => setStage(event.target.value)}>
          <option value="">Any stage</option>{stages.map((value) => <option key={value} value={value}>{label(value)}</option>)}
        </Select></label>
        <label>Documented skill<Input value={skill} onChange={(event) => setSkill(event.target.value)} maxLength={120} /></label>
        <label>Evidence status<Select value={evidence} onChange={(event) => setEvidence(event.target.value)} disabled={!requirements.length}>
          <option value="">Any evidence status</option>
          {Object.entries(evidenceLabels).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
        </Select></label>
      </div>
      {columns.length > 0 && <fieldset className="evidence-options evidence-spaced"><legend>Filter by approved requirement</legend>
        {columns.map((item) => <label key={item.id}><input type="checkbox" checked={requirements.includes(item.id)} onChange={() => {
          const next = changeMembership(requirements, item.id); setRequirements(next); if (!next.length) setEvidence("");
        }} /> {item.title ?? item.description}</label>)}
      </fieldset>}
      <div className="jd-actions evidence-spaced">
        <Button variant="outline" onClick={reset}>Reset filters</Button>
        <Button variant="outline" disabled={!selected.length || !view.currentId || running} onClick={() => void run(selected)}>Analyse selected</Button>
        <Button variant="outline" disabled={selected.length < 2 || selected.length > 3 || !view.currentId}
          onClick={() => router.push(`/campaigns/${view.id}/evidence/compare?${new URLSearchParams(selected.map((id) => ["candidate", id]))}`)}>Compare selected</Button>
        <span className="muted" aria-live="polite">{rows.length} shown · {selected.length} selected. Compare 2–3 candidates.</span>
      </div>
      {rows.length ? <div className="evidence-scroll evidence-spaced" tabIndex={0} role="region" aria-label="Scrollable evidence matrix">
        <table className="evidence-table"><caption className="sr-only">Candidate evidence by approved requirement</caption>
          <thead><tr><th scope="col">Candidate</th><th scope="col">Analysis</th>{columns.map((item) => <th key={item.id} scope="col">
            <small>{item.priority === "REQUIRED" ? "Required" : "Preferred"}</small>{item.title ?? item.description}
          </th>)}</tr></thead>
          <tbody>{rows.map((candidate) => <tr key={candidate.id}>
            <th scope="row"><div className="evidence-candidate">
              <input aria-label={`Select ${candidate.alias}`} type="checkbox" checked={selected.includes(candidate.id)}
                disabled={!selected.includes(candidate.id) && selected.length >= 50}
                onChange={() => setSelected(changeMembership(selected, candidate.id))} />
              <div><Link href={`/candidates/${candidate.id}?blind=1`}>{candidate.alias}</Link><small>{label(candidate.stage)}</small></div>
            </div></th>
            <td>{analysisLabels[candidate.status]}</td>
            {columns.map((item) => {
              const cell = candidate.evidence.find((result) => result.requirementId === item.id);
              return <td key={item.id}>{cell ? <Link aria-label={`${candidate.alias} · ${item.title ?? item.description} · ${evidenceLabels[cell.status]}`}
                href={`/candidates/${candidate.id}?blind=1#evidence-${cell.id}`}><EvidenceBadge status={cell.status} /></Link>
                : <span className="muted">{candidate.status === "NOT_ANALYSED" ? "Not analysed" : "—"}</span>}</td>;
            })}
          </tr>)}</tbody>
        </table>
      </div> : <p className="muted evidence-spaced">{view.candidates.length ? "No candidates match the selected filters." : "Upload and process resumes to begin candidate evidence review."}</p>}
    </Card>
  </div>;
}
