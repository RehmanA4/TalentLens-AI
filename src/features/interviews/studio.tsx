"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, Input, Select, Textarea } from "@/components/ui/primitives";
import { callApi } from "@/features/resumes/client-api";
import { categoryLabels, defaultConfig, focusLabels, kitText, type Question } from "./model";
import type { getInterviewKit, listInterviewKits } from "./service";

type Kit = Awaited<ReturnType<typeof getInterviewKit>>;
type Choices = { id: string; title: string }[];
type Candidate = { id: string; alias: string; stage: string };

export function InterviewStudio({ campaigns, campaignId, candidates, candidateId, view, initialKitId }: {
  campaigns: Choices; campaignId: string; candidates: Candidate[]; candidateId: string;
  view: Awaited<ReturnType<typeof listInterviewKits>> | null;
  initialKitId?: string;
}) {
  const router = useRouter();
  const [kits, setKits] = useState(view?.kits ?? []);
  const [selected, setSelected] = useState(kits.find(kit => kit.id === initialKitId)?.id ?? kits[0]?.id ?? "");
  const active = kits.find(kit => kit.id === selected);
  const [focus, setFocus] = useState(active?.document.focus ?? defaultConfig.focus);
  const [duration, setDuration] = useState(String(active?.document.duration ?? defaultConfig.duration));
  const [questions, setQuestions] = useState(active?.document.questions ?? []);
  const [busy, setBusy] = useState<"generate" | "save" | null>(null);
  const [error, setError] = useState("");
  const dirty = Boolean(active && JSON.stringify(questions) !== JSON.stringify(active.document.questions));
  const provenance = active?.provider === "fixture" ? "Synthetic demo interview kit" : active?.provider === "local_synthetic" ? "Local synthetic interview kit" : "Live AI interview kit";
  const payload = active && { ...active.document, questions };
  function open(kit: Kit) {
    setSelected(kit.id); setQuestions(kit.document.questions); setFocus(kit.document.focus);
    setDuration(String(kit.document.duration)); setError("");
  }
  function edit(id: string, values: Partial<Question>) {
    setQuestions(previous => previous.map(question => question.id === id ? { ...question, ...values } : question));
  }
  async function generate() {
    if (!view?.ready || busy) return;
    setBusy("generate"); setError("");
    try {
      const kit = await callApi<Kit>(`/api/v1/candidates/${candidateId}/interview-kits`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ focus, duration: Number(duration) }),
      });
      setKits(previous => [kit, ...previous]); open(kit); toast.success("Interview kit generated");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Interview generation failed. Try again."); }
    finally { setBusy(null); }
  }
  async function save() {
    if (!active || busy) return;
    setBusy("save"); setError("");
    try {
      const saved = await callApi<Kit>(`/api/v1/interview-kits/${active.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ updatedAt: active.updatedAt, questions }),
      });
      setKits(previous => previous.map(kit => kit.id === saved.id ? saved : kit)); open(saved); toast.success("Interview kit saved");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The interview kit could not be saved."); }
    finally { setBusy(null); }
  }
  async function copy() {
    if (!payload) return;
    try { await navigator.clipboard.writeText(kitText(payload, false, provenance)); toast.success("Interview kit copied"); }
    catch { setError("Clipboard access was denied. Export the kit or copy selected text."); }
  }
  function download(markdown: boolean) {
    if (!payload) return;
    const href = URL.createObjectURL(new Blob([kitText(payload, markdown, provenance)], { type: markdown ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = href;
    link.download = `interview-kit-${view?.alias ?? "candidate"}.${markdown ? "md" : "txt"}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  function add() {
    setQuestions(previous => [...previous, {
      id: crypto.randomUUID(), category: "TECHNICAL", requirementId: null, sourceId: null, text: "",
      reason: "Explore the job-related topic raised by this question.", followUp: "Could you give a concrete example?",
      guidance: "Record what the candidate describes and any open questions.", discussion: ["Approach and supporting details"],
    }]);
  }
  const date = (value: string) => new Date(value).toLocaleString("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
  return <div className="page-stack">
    <Card className="content-card">
      <div className="interview-fields">
        <label className="posting-field">Hiring campaign<Select value={campaignId} disabled={!campaigns.length || !!busy}
          onChange={event => router.push(`/interviews?campaignId=${event.target.value}`)}>
          {!campaigns.length && <option value="">No campaigns</option>}
          {campaigns.map(item => <option value={item.id} key={item.id}>{item.title}</option>)}
        </Select></label>
        <label className="posting-field">Candidate<Select value={candidateId} disabled={!candidates.length || !!busy}
          onChange={event => router.push(`/interviews?campaignId=${campaignId}&candidateId=${event.target.value}`)}>
          {!candidates.length && <option value="">No candidates</option>}
          {candidates.map(item => <option value={item.id} key={item.id}>{item.alias} · {item.stage}</option>)}
        </Select></label>
        <label className="posting-field">Interview focus<Select value={focus} disabled={!!busy} onChange={event => setFocus(event.target.value as typeof focus)}>
          {Object.entries(focusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select></label>
        <label className="posting-field">Duration in minutes<Input type="number" min={25} max={120} step={1} value={duration} disabled={!!busy}
          onChange={event => setDuration(event.target.value)} /></label>
      </div>
      <div className="jd-actions evidence-spaced">
        <Button disabled={!view?.ready || !!busy || !Number.isInteger(Number(duration)) || Number(duration) < 25 || Number(duration) > 120}
          onClick={() => void generate()}>{active ? "Regenerate separate kit" : "Generate interview kit"}</Button>
        {candidateId && <Button asChild variant="outline"><Link href={`/candidates/${candidateId}?blind=1`}>Candidate evidence</Link></Button>}
        {campaignId && <Button asChild variant="outline"><Link href={`/pipeline?campaignId=${campaignId}`}>Hiring pipeline</Link></Button>}
      </div>
      {!view?.ready && <p className="muted evidence-spaced">Choose a candidate with a processed synthetic resume and an approved current requirement set.</p>}
      {busy === "generate" && <p role="status" className="muted evidence-spaced">Generating and validating questions…</p>}
      {error && <p role="alert" className="jd-warning">{error}</p>}
    </Card>
    {active && payload ? <>
      <Card className="content-card">
        <div className="section-heading"><div><h2>Interview overview</h2><p>{payload.overview}</p></div><Badge>{provenance}</Badge></div>
        <p className="evidence-spaced">{payload.duration} minutes · {payload.guidance}</p>
        {active.model && <p className="muted evidence-spaced">{active.model}</p>}
        <label className="posting-field evidence-spaced">Kit history<Select value={selected} disabled={!!busy} onChange={event => {
          const kit = kits.find(item => item.id === event.target.value); if (kit) open(kit);
        }}>
          {kits.map((kit, index) => <option key={kit.id} value={kit.id}>Kit {kits.length - index} · {date(kit.createdAt)} UTC{kit.stale ? " · Stale" : ""}</option>)}
        </Select></label>
        {active.stale && <p className="jd-warning">The approved requirements or candidate evidence changed. Generate a current kit before editing.</p>}
        <div className="jd-actions evidence-spaced">
          <Button disabled={active.stale || !dirty || !!busy || !questions.length} onClick={() => void save()}>Save interview kit</Button>
          <Button variant="outline" onClick={() => void copy()}>Copy kit</Button>
          <Button variant="outline" onClick={() => download(true)}>Export Markdown</Button>
          <Button variant="outline" onClick={() => download(false)}>Export plain text</Button>
          <span role="status" className="muted">{busy === "save" ? "Saving…" : dirty ? "Unsaved edits" : "Kit saved"}</span>
        </div>
      </Card>
      <Card className="content-card">
        <div className="section-heading"><div><h2>Interview questions</h2><p>{questions.length} questions · Select a question to edit its wording and guidance.</p></div>
          <Button variant="outline" disabled={active.stale || questions.length >= 20 || !!busy} onClick={add}>Add question</Button></div>
        <div className="resume-documents evidence-spaced">{questions.map((question, index) => {
          const requirement = payload.requirements.find(item => item.id === question.requirementId);
          const source = payload.sources.find(item => item.id === question.sourceId);
          return <article className="jd-criterion" key={question.id} aria-label={`Question ${index + 1}`}>
            <div className="section-heading"><div><h3>{index + 1}. {question.text || "New question"}</h3>
              {requirement && <p>{requirement.priority === "REQUIRED" ? "Required" : "Preferred"} · {requirement.description}</p>}</div>
              <Badge>{categoryLabels[question.category]}</Badge></div>
            {source && <details><summary>Inspect supporting evidence</summary>
              <blockquote>“{source.quote}” <small>{source.page ? `Page ${source.page}` : source.paragraph ? `Paragraph ${source.paragraph}` : "Source location unavailable"}</small></blockquote>
              {source.evidenceId && !active.stale && <Link href={`/candidates/${candidateId}?blind=1#evidence-${source.evidenceId}`}>Open candidate evidence</Link>}
            </details>}
            <details><summary>Question details and editing</summary>
              <fieldset className="posting-fields evidence-spaced" disabled={active.stale || !!busy}>
                <label className="posting-field">Question text<Textarea value={question.text} maxLength={750} onChange={event => edit(question.id, { text: event.target.value })} /></label>
                <div className="interview-fields">
                  <label className="posting-field">Category<Select value={question.category} onChange={event => edit(question.id, { category: event.target.value as Question["category"] })}>
                    {Object.entries(categoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </Select></label>
                  <label className="posting-field">Approved requirement<Select value={question.requirementId ?? ""} onChange={event =>
                    edit(question.id, { requirementId: event.target.value || null, sourceId: null })}>
                    <option value="">None</option>{payload.requirements.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
                  </Select></label>
                  <label className="posting-field">Resume excerpt<Select value={question.sourceId ?? ""} onChange={event =>
                    edit(question.id, { sourceId: event.target.value ? Number(event.target.value) : null })}>
                    <option value="">None</option>{payload.sources.filter(item => !item.requirementId || item.requirementId === question.requirementId)
                      .map(item => <option value={item.id} key={item.id}>{item.quote.slice(0, 110)}</option>)}
                  </Select></label>
                </div>
                <label className="posting-field">Reason for asking<Input value={question.reason} maxLength={420} onChange={event => edit(question.id, { reason: event.target.value })} /></label>
                <label className="posting-field">Suggested follow-up<Input value={question.followUp} maxLength={420} onChange={event => edit(question.id, { followUp: event.target.value })} /></label>
                <label className="posting-field">Interviewer guidance<Textarea value={question.guidance} maxLength={500} onChange={event => edit(question.id, { guidance: event.target.value })} /></label>
                <label className="posting-field">Discussion points, one per line<Textarea value={question.discussion.join("\n")} onChange={event =>
                  edit(question.id, { discussion: event.target.value.split("\n") })} /></label>
                <div><Button variant="outline" onClick={() => setQuestions(previous => previous.filter(item => item.id !== question.id))}>Remove question</Button></div>
              </fieldset>
            </details>
          </article>;
        })}</div>
      </Card>
    </> : <Card className="content-card"><h2>No interview kit yet</h2><p className="muted">Choose a campaign and candidate, then generate a kit.</p></Card>}
  </div>;
}
