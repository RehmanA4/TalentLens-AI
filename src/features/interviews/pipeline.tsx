"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, Input, Select, Textarea } from "@/components/ui/primitives";
import { callApi } from "@/features/resumes/client-api";
import { analysisLabels } from "@/features/evidence/schema";
import { decisionLabels, stageLabels, stages, transitions, type FeedbackInput, type Stage } from "./pipeline-model";
import type { getCampaignPipeline } from "./pipeline-service";

type Pipeline = Awaited<ReturnType<typeof getCampaignPipeline>>;
type Candidate = Pipeline["candidates"][number];
const date = (value: string) => new Date(value).toLocaleString("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const displayStage = (stage: Stage) => ["HIRED", "NOT_PROCEEDING"].includes(stage) ? "DECISION_RECORDED" : stage;

function CandidateCard({ candidate, view }: { candidate: Candidate; view: Pipeline }) {
  const router = useRouter();
  const [next, setNext] = useState("");
  const [notes, setNotes] = useState(candidate.notes);
  const [time, setTime] = useState(candidate.interviewAt?.slice(0, 16) ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const latest = candidate.feedback.find(item => item.setId === view.currentId);
  const initial = (latest?.content ?? {}) as Partial<FeedbackInput>;
  const [completed, setCompleted] = useState(latest?.completed ?? false);
  const [decision, setDecision] = useState((latest?.decision ?? "") as keyof typeof decisionLabels | "");
  const [skills, setSkills] = useState(initial.skills ?? "");
  const [verification, setVerification] = useState(initial.verification ?? "");
  const [feedbackNotes, setFeedbackNotes] = useState(initial.notes ?? "");
  const [rationale, setRationale] = useState(initial.rationale ?? "");
  const [observations, setObservations] = useState(Object.fromEntries((initial.observations ?? []).map(item => [item.requirementId, item.text])));
  const feedbackAllowed = !!view.currentId && ["INTERVIEW", "INTERVIEWED", "DECISION_RECORDED"].includes(candidate.stage);
  const endpoint = `/api/v1/candidates/${candidate.id}/pipeline`;
  async function send(method: "PATCH" | "POST", body: object, result: string) {
    setBusy(true); setError("");
    try {
      await callApi(endpoint, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ updatedAt: candidate.updatedAt, ...body }) });
      toast.success(result); router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The pipeline update failed. Try again.");
      setBusy(false);
    }
  }
  function move(target?: string) {
    const interviewAt = time ? new Date(time + "Z") : null;
    if (interviewAt && Number.isNaN(interviewAt.getTime())) { setError("Choose a valid interview date and time."); return; }
    void send("PATCH", { target, notes, interviewAt: interviewAt?.toISOString() ?? null }, target ? "Candidate stage updated" : "Pipeline details saved");
  }
  const supported = candidate.evidence.filter(item => item.status === "SUPPORTED").length;
  return <article className="jd-criterion pipeline-candidate" aria-label={candidate.alias}>
    <div className="section-heading"><div><h3>{candidate.alias}</h3>
      <p>{analysisLabels[candidate.analysis]} evidence · {supported} supported</p></div><Badge>{stageLabels[candidate.stage]}</Badge></div>
    {candidate.skills.length > 0 && <p className="muted">{candidate.skills.slice(0, 4).join(" · ")}</p>}
    {candidate.interviewAt && <p>Interview planned for {date(candidate.interviewAt)} UTC</p>}
    <div className="jd-actions">
      <Button asChild variant="outline"><Link href={`/candidates/${candidate.id}?blind=1`}>Candidate evidence</Link></Button>
      <Button asChild variant="outline"><Link href={`/interviews?campaignId=${view.id}&candidateId=${candidate.id}`}>Interview kits</Link></Button>
    </div>
    {error && <p role="alert" className="jd-warning">{error}</p>}
    {busy && <p role="status" className="muted">Saving update…</p>}
    <details><summary>Stage and recruiter notes</summary>
      <fieldset className="posting-fields evidence-spaced" disabled={busy || candidate.archivedCampaign}>
        <label className="posting-field">Next stage<Select value={next} onChange={event => setNext(event.target.value)}>
          <option value="">Select a stage</option>
          {transitions[candidate.stage].map(stage => <option value={stage} key={stage}>{stageLabels[stage]}</option>)}
        </Select></label>
        <label className="posting-field">Interview date and time (UTC)<Input type="datetime-local" value={time} onChange={event => setTime(event.target.value)} /></label>
        <label className="posting-field">Recruiter notes<Textarea value={notes} maxLength={2500} onChange={event => setNotes(event.target.value)} /></label>
        <div className="jd-actions">
          <Button onClick={() => move(next)} disabled={!next}>Move candidate</Button>
          <Button variant="outline" onClick={() => move()}>Save pipeline notes</Button>
        </div>
      </fieldset>
      <h4 className="evidence-spaced">Stage history</h4>
      {candidate.history.length ? <ul className="jd-bullets">{candidate.history.map(item =>
        <li key={item.id}>{stageLabels[item.from]} → {stageLabels[item.to]} · {date(item.date)} UTC</li>)}</ul>
        : <p className="muted">No stage changes recorded.</p>}
    </details>
    {(feedbackAllowed || candidate.feedback.length > 0) && <details><summary>Interview feedback</summary>
      {feedbackAllowed && <fieldset className="posting-fields evidence-spaced" disabled={busy || candidate.archivedCampaign}>
        <label><input type="checkbox" checked={completed} onChange={event => setCompleted(event.target.checked)} /> Interview completed</label>
        {view.requirements.map(item => <label className="posting-field" key={item.id}>Observation for {item.title ?? item.description}
          <Textarea value={observations[item.id] ?? ""} maxLength={1000} onChange={event =>
            setObservations(previous => ({ ...previous, [item.id]: event.target.value }))} /></label>)}
        <label className="posting-field">Skills demonstrated<Textarea value={skills} maxLength={2000} onChange={event => setSkills(event.target.value)} /></label>
        <label className="posting-field">Further verification<Textarea value={verification} maxLength={2000} onChange={event => setVerification(event.target.value)} /></label>
        <label className="posting-field">Interviewer notes<Textarea value={feedbackNotes} maxLength={3000} onChange={event => setFeedbackNotes(event.target.value)} /></label>
        <label className="posting-field">Recruiter decision<Select value={decision} onChange={event => setDecision(event.target.value as typeof decision)}>
          <option value="">None recorded</option>{Object.entries(decisionLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </Select></label>
        {decision && <label className="posting-field">Decision rationale<Textarea value={rationale} maxLength={2000} onChange={event => setRationale(event.target.value)} /></label>}
        <div><Button disabled={!!decision && (!completed || !rationale.trim())} onClick={() => void send("POST", {
          setId: view.currentId, completed, decision: decision || null, skills, verification, notes: feedbackNotes, rationale,
          observations: Object.entries(observations).filter(([, text]) => text.trim()).map(([requirementId, text]) => ({ requirementId, text })),
        }, "Interview feedback recorded")}>Record feedback</Button></div>
      </fieldset>}
      {candidate.feedback.length > 0 && <ul className="jd-bullets">{candidate.feedback.map(item => {
        const previous = item.content as Partial<FeedbackInput> & { requirementLabels?: Record<string, string> };
        return <li key={item.id}><details><summary>{date(item.createdAt)} UTC · {item.completed ? "Completed" : "In progress"}
          {item.setId !== view.currentId ? " · Earlier requirement set" : ""}</summary>
          {item.decision && <p>{decisionLabels[item.decision as keyof typeof decisionLabels]} · {previous.rationale}</p>}
          {previous.skills && <p>Skills demonstrated — {previous.skills}</p>}
          {previous.verification && <p>Further verification — {previous.verification}</p>}
          {previous.notes && <p>{previous.notes}</p>}
          {previous.observations?.map(observation => <p key={observation.requirementId}>
            {previous.requirementLabels?.[observation.requirementId] ?? "Approved requirement observation"} — {observation.text}</p>)}
        </details></li>;
      })}</ul>}
    </details>}
  </article>;
}

export function PipelineBoard({ campaigns, view }: { campaigns: { id: string; title: string }[]; view: Pipeline | null }) {
  const router = useRouter();
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const groups = stages.filter(stage => stage !== "HIRED" && stage !== "NOT_PROCEEDING");
  const shown = (view?.candidates ?? []).filter(item => (!filter || displayStage(item.stage) === filter) &&
    [item.alias, ...item.skills].some(text => text.toLowerCase().includes(query.trim().toLowerCase())));
  return <div className="page-stack">
    <Card className="content-card">
      <div className="interview-fields">
        <label className="posting-field">Hiring campaign<Select value={view?.id ?? ""} disabled={!campaigns.length}
          onChange={event => router.push(`/pipeline?campaignId=${event.target.value}`)}>
          {!campaigns.length && <option value="">No campaigns</option>}
          {campaigns.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        </Select></label>
        <label className="posting-field">Stage filter<Select value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">All stages</option>{groups.map(stage => <option value={stage} key={stage}>{stageLabels[stage]}</option>)}
        </Select></label>
        <label className="posting-field">Search candidates<Input value={query} maxLength={100} onChange={event => setQuery(event.target.value)}
          placeholder="Candidate alias or documented skill" /></label>
      </div>
      {view ? <div className="jd-tags evidence-spaced">{groups.map(stage => <Badge key={stage}>
        {stageLabels[stage]} · {view.candidates.filter(item => displayStage(item.stage) === stage).length}</Badge>)}</div>
        : <div className="evidence-spaced"><Button asChild variant="outline"><Link href="/campaigns/new">Create a campaign</Link></Button></div>}
    </Card>
    {view && shown.length ? groups.map(stage => {
      const rows = shown.filter(item => displayStage(item.stage) === stage);
      return rows.length ? <Card className="content-card" key={stage}>
        <div className="section-heading"><h2>{stageLabels[stage]}</h2><Badge>{rows.length}</Badge></div>
        <div className="pipeline-cards evidence-spaced">{rows.map(candidate => <CandidateCard
          key={`${candidate.id}-${candidate.updatedAt}`} candidate={candidate} view={view} />)}</div>
      </Card> : null;
    }) : <Card className="content-card"><h2>No candidates to display</h2>
      <p className="muted">{view?.candidates.length ? "Try another stage or search term." : "Upload resumes to populate this campaign’s pipeline."}</p></Card>}
  </div>;
}
