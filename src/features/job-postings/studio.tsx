"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clipboard, Download, FileText, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, Input, Select, Textarea } from "@/components/ui/primitives";
import { callApi } from "@/features/resumes/client-api";
import { defaults, type Configuration, type Platform } from "./model";
import { platformInfo } from "./platforms";
import type { draftView, studioCampaign } from "./service";

type Draft = ReturnType<typeof draftView>;
type Campaign = Awaited<ReturnType<typeof studioCampaign>>;
const controls = [
  { key: "tone", label: "Posting tone", options: { PROFESSIONAL: "Professional", CONVERSATIONAL: "Conversational", CONCISE: "Concise" } },
  { key: "experience", label: "Target experience", options: { UNSPECIFIED: "Unspecified", ENTRY: "Entry level", MID: "Mid-level", SENIOR: "Senior" } },
  { key: "audience", label: "Target audience", options: { GENERAL: "General", TECHNICAL: "Technical", BUSINESS: "Business" } },
  { key: "organization", label: "Company context", options: { UNSPECIFIED: "Unspecified", STARTUP: "Startup", ESTABLISHED: "Established company" } },
] as const;

export function PostingStudio({ choices, campaign, initialId, initialChannel }: {
  choices: { id: string; title: string }[]; campaign: Campaign | null; initialId?: string; initialChannel?: Platform;
}) {
  const router = useRouter();
  const [drafts, setDrafts] = useState(campaign?.drafts ?? []);
  const [activeId, setActiveId] = useState(drafts.find(item => item.id === initialId)?.id ?? drafts[0]?.id ?? "");
  const active = drafts.find(item => item.id === activeId);
  const [config, setConfig] = useState<Configuration>(active?.configuration ?? defaults);
  const [channel, setChannel] = useState<Platform>(initialChannel ?? "GENERAL_JOB_BOARD");
  const [buffers, setBuffers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"generate" | "save" | null>(null);
  const [error, setError] = useState("");
  const variant = active?.variants.find(item => item.platform === channel) ?? active?.variants[0];
  const bufferKey = active && variant ? `${active.id}:${variant.platform}` : "";
  const saved = variant?.edited ?? variant?.generated ?? "";
  const content = buffers[bufferKey] ?? saved;
  const dirty = content !== saved;

  function field<Key extends keyof Configuration>(key: Key, value: Configuration[Key]) {
    setConfig(previous => ({ ...previous, [key]: value }));
  }
  async function generate() {
    if (!campaign?.ready || busy) return;
    setBusy("generate"); setError("");
    try {
      const draft = await callApi<Draft>(`/api/v1/campaigns/${campaign.id}/postings`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(config),
      });
      setDrafts(previous => [draft, ...previous]); setActiveId(draft.id);
      setConfig(draft.configuration ?? config);
      toast.success("Advertisement draft created");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The advertisement could not be generated.");
    } finally { setBusy(null); }
  }
  async function save() {
    if (!active || !variant || active.stale || busy) return;
    setBusy("save"); setError("");
    try {
      const draft = await callApi<Draft>(`/api/v1/job-postings/${active.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform: variant.platform, content, updatedAt: active.updatedAt }),
      });
      setDrafts(previous => previous.map(item => item.id === draft.id ? draft : item));
      setBuffers(previous => {
        const next = { ...previous };
        delete next[bufferKey];
        return next;
      });
      toast.success("Draft edits saved");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The draft could not be saved.");
    } finally { setBusy(null); }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(plainText(content));
      toast.success("Advertisement copied");
    } catch { setError("Clipboard access was denied. Select the text in the advertisement editor to copy it."); }
  }
  function download(markdown: boolean) {
    const title = (campaign?.title ?? "advertisement").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 80);
    const url = URL.createObjectURL(new Blob([markdown ? content : plainText(content)], {
      type: markdown ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8",
    }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${title}-${channel.toLowerCase()}.${markdown ? "md" : "txt"}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const date = (value: string) => new Date(value).toLocaleString("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

  return <div className="page-stack">
    <Card className="content-card">
      <label className="posting-field">Hiring campaign
        <Select value={campaign?.id ?? ""} onChange={event => router.push(`/job-postings?campaignId=${event.target.value}`)}>
          {!choices.length && <option value="">No campaigns available</option>}
          {choices.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        </Select>
      </label>
      {!campaign && <div className="jd-actions evidence-spaced"><Button asChild><Link href="/campaigns/new">Create a campaign</Link></Button></div>}
      {campaign && <>
        <div className="section-heading evidence-spaced"><div><h2>{campaign.title}</h2>
          <p>{campaign.company} · {campaign.location} · Job description revision {campaign.jdRevision}</p></div>
          <Badge>{campaign.ready ? "Requirements approved" : "Approval needed"}</Badge></div>
        <details className="evidence-spaced"><summary>Job description and approved requirements</summary>
          <p className="preformatted evidence-spaced">{campaign.jobDescription}</p>
          {campaign.requirements.length > 0 && <ul className="jd-bullets">{campaign.requirements.map(item =>
            <li key={item.id}>{item.priority === "REQUIRED" ? "Required" : "Preferred"} · {item.description}</li>)}</ul>}
        </details>
        {!campaign.ready && <div className="jd-actions evidence-spaced">
          <Button asChild variant="outline"><Link href={`/campaigns/${campaign.id}`}>Open campaign requirements</Link></Button>
        </div>}
      </>}
    </Card>
    {campaign && <div className="posting-layout">
      <Card className="content-card">
        <h2>Posting configuration</h2>
        <fieldset className="posting-fields" aria-label="Advertisement inputs" disabled={!!busy}>
          {controls.map(({ key, label, options }) => <label className="posting-field" key={key}>{label}
            <Select value={config[key]} disabled={!!busy} onChange={event => field(key, event.target.value as Configuration[typeof key])}>
              {Object.entries(options).map(([value, title]) => <option value={value} key={value}>{title}</option>)}
            </Select></label>)}
          <label className="posting-field">Company introduction<Textarea value={config.companyIntro} maxLength={700} onChange={e => field("companyIntro", e.target.value)} /></label>
          <label className="posting-field">Compensation or stipend<Input value={config.compensation} maxLength={300} onChange={e => field("compensation", e.target.value)} /></label>
          <label className="posting-field">Benefits<Textarea value={config.benefits} maxLength={700} onChange={e => field("benefits", e.target.value)} /></label>
          <label className="posting-field">Application instructions<Textarea value={config.application} maxLength={700} onChange={e => field("application", e.target.value)} /></label>
          {campaign.employmentType === "INTERNSHIP" && <label className="posting-field">Internship duration<Input value={config.duration}
            maxLength={160} onChange={e => field("duration", e.target.value)} /></label>}
        </fieldset>
        <p className="muted evidence-spaced">Use details you can confirm. Blank fields can use clearly labelled information already in the job description.</p>
        <div className="jd-actions evidence-spaced"><Button onClick={() => void generate()} disabled={!campaign.ready || !!busy}>
          <Sparkles size={16} aria-hidden /> {active ? "Regenerate advertisement" : "Generate advertisement"}</Button></div>
        {busy === "generate" && <p role="status" className="evidence-spaced">Generating and validating advertisement…</p>}
        {error && <div role="alert" className="jd-warning">{error}</div>}
      </Card>
      <Card className="content-card">
        <div className="section-heading"><div><h2>Advertisement draft</h2>
          <p>Review the draft before sharing it. Publishing takes place on the selected channel.</p></div>
          {active && <Badge>{active.provider === "fixture" ? "Synthetic demo generation" : active.provider ? "Live AI generation" : "Provenance unavailable"}</Badge>}
        </div>
        {!active ? <div className="posting-empty"><FileText aria-hidden size={27} /><h3>No advertisement yet</h3>
          <p className="muted">Generate a draft from the campaign’s approved requirements.</p></div> : <>
          <div className="posting-fields posting-fields-inline evidence-spaced">
            <label className="posting-field">Draft history<Select disabled={!!busy} value={activeId} onChange={event => {
              const next = drafts.find(item => item.id === event.target.value);
              if (next) { setActiveId(next.id); setConfig(next.configuration ?? defaults); setChannel("GENERAL_JOB_BOARD"); setError(""); }
            }}>
              {drafts.map((item, index) => <option key={item.id} value={item.id}>Draft {drafts.length - index} · {date(item.createdAt)} UTC{item.stale ? " · Stale" : ""}</option>)}
            </Select></label>
            <label className="posting-field">Posting variant<Select disabled={!!busy} value={variant?.platform} onChange={event => setChannel(event.target.value as Platform)}>
              {active.variants.map(item => <option key={item.platform} value={item.platform}>{platformInfo[item.platform].name}</option>)}
            </Select></label>
          </div>
          {active.stale && <p className="jd-warning">This draft uses an earlier job description or approved requirement set. Generate a current draft before publishing.</p>}
          {active.model && <p className="muted evidence-spaced">{active.model} · JD revision {active.jdRevision}</p>}
          <label className="posting-field evidence-spaced">Advertisement content
            <Textarea id="posting-editor-ready" className="posting-editor" value={content} maxLength={16000} readOnly={active.stale || busy === "save"}
              onChange={event => setBuffers(previous => ({ ...previous, [bufferKey]: event.target.value }))} />
          </label>
          <div className="jd-actions evidence-spaced">
            <Button disabled={active.stale || !dirty || content.trim().length < 10 || !!busy} onClick={() => void save()}>Save draft</Button>
            <Button variant="outline" onClick={() => void copy()}><Clipboard size={15} aria-hidden /> Copy</Button>
            <Button variant="outline" onClick={() => download(true)}><Download size={15} aria-hidden /> Export Markdown</Button>
            <Button variant="outline" onClick={() => download(false)}>Export plain text</Button>
          </div>
          <p className="muted evidence-spaced" role="status">{busy === "save" ? "Saving draft…" : dirty ? "Unsaved edits" : "Draft saved"}</p>
          {!!active.missing.length && <div className="jd-warning">
            <h3>Information missing at generation</h3>
            <ul className="jd-bullets">{active.missing.map(item => <li key={item}>{item}</li>)}</ul>
          </div>}
        </>}
      </Card>
    </div>}
    {!!active?.recommendations.length && <Card className="content-card">
      <div className="section-heading"><div><h2>Recommended platforms</h2>
        <p>Curated guidance based on the campaign and audience. Confirm current listing requirements on the platform.</p></div></div>
      <div className="posting-recommendations evidence-spaced">{active.recommendations.map(item => {
        const info = platformInfo[item.platform];
        return <article className="jd-criterion" key={item.platform}>
          <h3>{info.name}</h3><p>{item.reason}</p>
          <dl className="jd-facts">
            <div><dt>Audience</dt><dd>{info.audience}</dd></div>
            <div><dt>Advantage</dt><dd>{info.advantage}</dd></div>
            <div><dt>Format</dt><dd>{info.format}</dd></div>
            <div><dt>Guidance</dt><dd>{info.guidance}</dd></div>
            <div><dt>Limitations</dt><dd>{info.limitation}</dd></div>
          </dl>
          <div className="jd-actions">
            <Button variant="outline" onClick={() => { setChannel(item.platform); document.getElementById("posting-editor-ready")?.focus(); }}>
              Use {info.name} variant</Button>
            {info.source && <a href={info.source} target="_blank" rel="noreferrer">Platform website</a>}
          </div>
        </article>;
      })}</div>
    </Card>}
  </div>;
}

function plainText(content: string) {
  return content.replace(/^#{1,6} +/gm, "");
}
