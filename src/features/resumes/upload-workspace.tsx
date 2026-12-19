"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, FileText, Files, UploadCloud, X } from "lucide-react";
import { toast } from "sonner";
import { Badge, Card, Select } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/presentation";
import { ResumeControls } from "./resume-controls";
import { callApi, fileRequest, resumeMessage, statuses, waitForSlot, type ResumeRow } from "./client-api";
import type { ResumeLimits } from "./files";

type Choice = { id: string; title: string; ready: boolean };
type Uploaded = ResumeRow & { alias: string };
type Selected = { id: string; file: File; state: "selected" | "working" | "uploaded" | "duplicate" | "failed"; message?: string };

export function UploadWorkspace({ campaigns, selected, limits, initial, samples, canDelete, allowCustomSynthetic }: {
  campaigns: Choice[]; selected: Choice | null; limits: ResumeLimits; initial: Uploaded[];
  samples: { id: string; filename: string }[]; canDelete: boolean; allowCustomSynthetic: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const stop = useRef(false);
  const active = useRef(false);
  const ticket = useRef(0);
  const [queue, setQueue] = useState<Selected[]>([]);
  const [rows, setRows] = useState(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [localConsent, setLocalConsent] = useState(false);
  const [loadingSamples, setLoadingSamples] = useState(false);
  const campaignId = selected?.id;
  const path = campaignId ? `/api/v1/campaigns/${campaignId}/resumes` : null;

  useEffect(() => {
    if (!path || !busy) return;
    const timer = window.setInterval(() => {
      const current = ++ticket.current;
      void callApi<{ items: Uploaded[] }>(path).then((result) => {
        if (current === ticket.current) setRows(result.items);
      }).catch(() => {});
    }, 750);
    return () => window.clearInterval(timer);
  }, [path, busy]);

  async function refresh() {
    if (!path) return;
    const current = ++ticket.current;
    try {
      const result = await callApi<{ items: Uploaded[] }>(path);
      if (current === ticket.current) setRows(result.items);
    } catch { setError("Processing status could not be refreshed. Reload this campaign."); }
  }

  function add(files: File[]) {
    if (active.current || !selected?.ready) return;
    const errors = [];
    const accepted: Selected[] = [];
    let size = queue.reduce((sum, entry) => sum + entry.file.size, 0);
    for (const file of files) {
      if (!/\.(pdf|docx)$/i.test(file.name)) { errors.push(`${file.name}: choose PDF or DOCX.`); continue; }
      if (!file.size || file.size > limits.fileBytes) { errors.push(`${file.name}: file is empty or exceeds the size limit.`); continue; }
      if (queue.length + accepted.length >= limits.files || size + file.size > limits.batchBytes) {
        errors.push("The selection exceeds the batch count or size limit."); break;
      }
      accepted.push({ id: crypto.randomUUID(), file, state: "selected" });
      size += file.size;
    }
    setQueue((previous) => [...previous, ...accepted]);
    setError(errors.join(" "));
  }

  async function loadSamples() {
    setLoadingSamples(true); setError("");
    try {
      const files = await Promise.all(samples.map(async ({ id, filename }) => {
        const response = await fetch(`/api/v1/resumes/samples/${id}`);
        if (!response.ok) throw new Error("Sample unavailable");
        const data = await response.blob();
        return new File([data], filename, { type: data.type });
      }));
      add(files);
    } catch { setError("The synthetic samples could not be loaded. Try again."); }
    finally { setLoadingSamples(false); }
  }

  function mark(id: string, state: Selected["state"], message?: string) {
    setQueue((previous) => previous.map((entry) => entry.id === id ? { ...entry, state, message } : entry));
  }

  async function start() {
    if (!path || active.current || !selected?.ready) return;
    const pending = queue.filter((entry) => entry.state === "selected" || entry.state === "failed");
    if (!pending.length) return;
    active.current = true; stop.current = false; setBusy(true); setError("");
    const batch = crypto.randomUUID();
    let cursor = 0;
    async function worker() {
      while (!stop.current && cursor < pending.length) {
        const entry = pending[cursor++];
        mark(entry.id, "working", "Uploading and validating");
        try {
          const result = await waitForSlot(() => callApi<{ duplicate: boolean; document: ResumeRow }>(path!, fileRequest(entry.file, batch, localConsent)));
          if (result.duplicate) { mark(entry.id, "duplicate", "Already uploaded to this campaign"); continue; }
          let document = result.document;
          if (document.status === "QUEUED" && !stop.current) {
            mark(entry.id, "working", "Extracting qualifications");
            document = await waitForSlot(() => callApi<ResumeRow>(`/api/v1/resumes/${document.id}/process`, { method: "POST" }));
          }
          mark(entry.id, "uploaded", statuses[document.status] ?? document.status);
        } catch (failure) {
          mark(entry.id, "failed", failure instanceof Error ? failure.message : "Upload failed. Try again.");
        }
      }
    }
    try {
      await Promise.all(Array.from({ length: Math.min(limits.concurrent, pending.length) }, worker));
      await refresh();
      toast.success(stop.current ? "Pending uploads paused" : "Batch finished");
    } finally { active.current = false; setBusy(false); }
  }

  const counts = [
    ["Selected files", queue.length], ["Processed", rows.filter((item) => item.status === "COMPLETED").length],
    ["Needs attention", rows.filter((item) => item.status === "REQUIRES_ATTENTION").length],
    ["Failed", rows.filter((item) => item.status === "FAILED").length + queue.filter((item) => item.state === "failed").length],
    ["Duplicates", queue.filter((item) => item.state === "duplicate").length],
  ] as const;

  return <div className="page-stack" aria-label="Resume upload workspace">
    <Card className="content-card">
      <div className="section-heading"><div><h2>Upload campaign</h2><p>Process resumes for a campaign with a current approved requirement set.</p></div>
        {selected && <Badge>{selected.ready ? "Requirements approved" : "Approval required"}</Badge>}</div>
      <label className="resume-picker">Hiring campaign<Select value={selected?.id ?? ""} disabled={busy || loadingSamples}
        onChange={(event) => router.push(`/resumes?campaignId=${encodeURIComponent(event.target.value)}`)}>
        {!selected && <option value="">Select a campaign</option>}
        {campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.title}</option>)}
      </Select></label>
      {!selected?.ready && <p className="jd-warning">{selected ? <Link className="text-link" href={`/campaigns/${selected.id}`}>Review and approve this campaign’s requirements <ArrowRight size={16} className="inline" /></Link>
        : <Link className="text-link" href="/campaigns/new">Create a hiring campaign <ArrowRight size={16} className="inline" /></Link>}</p>}
    </Card>
    {selected?.ready && <Card className="content-card"><h2>Select resumes</h2>
      <div className={`resume-drop ${dragging ? "resume-dragging" : ""}`} onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); if (!busy) add(Array.from(event.dataTransfer.files)); }}>
        <span className="empty-icon"><UploadCloud size={21} aria-hidden /></span><strong>Drag and drop PDFs or DOCX files</strong>
        <p className="muted">Up to {limits.files} files, {limits.fileBytes / 1024 ** 2} MiB per file and {limits.batchBytes / 1024 ** 2} MiB per batch.</p>
        <input ref={input} type="file" multiple hidden accept=".pdf,.docx" onChange={(event) => { add(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
        <div className="jd-actions">
          <Button type="button" variant="outline" disabled={busy || loadingSamples} onClick={() => input.current?.click()}>Select files</Button>
          <Button type="button" variant="outline" disabled={busy || loadingSamples} onClick={() => void loadSamples()}>{loadingSamples ? "Loading samples…" : "Load sample resumes"}</Button>
        </div>
      </div>
      {allowCustomSynthetic && <label className="jd-notice block"><input type="checkbox" checked={localConsent} disabled={busy}
        onChange={(event) => setLocalConsent(event.target.checked)} />{" "}I confirm my own test files are fully synthetic. TalentLens processes them without sending their contents to an external AI provider.</label>}
      {error && <p className="form-error jd-notice" role="alert">{error}</p>}
      {queue.length > 0 && <ul className="resume-queue">{queue.map((item) => <li key={item.id}><FileText size={16} aria-hidden />
        <div><strong>{item.file.name}</strong><p className="muted">{item.message ?? `${Math.ceil(item.file.size / 1024)} KiB · Selected`}</p></div>
        {!busy && <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${item.file.name}`} onClick={() => setQueue((previous) => previous.filter((entry) => entry.id !== item.id))}><X size={17} /></Button>}
      </li>)}</ul>}
      <div className="jd-actions jd-review-actions">
        <Button type="button" disabled={busy || loadingSamples || !queue.some((item) => item.state === "selected" || item.state === "failed")} onClick={() => void start()}>
          {busy ? "Processing batch…" : "Upload and process"}</Button>
        {busy && <Button type="button" variant="outline" onClick={() => { stop.current = true; setError("Pending operations will pause after the current files finish."); }}>Stop pending files</Button>}
      </div>
    </Card>}
    {selected && <><section aria-label="Batch summary" className="resume-counts">{counts.map(([label, count]) =>
      <Card className="metric-card" key={label}><div className="metric-number">{count}</div><p>{label}</p></Card>)}</section>
      <Card className="content-card" aria-label="Document processing">
        <div className="section-heading"><div><h2>Recent documents</h2><p>Latest 50 resumes for this campaign. Status reflects saved processing steps.</p></div>
          <Button asChild variant="outline"><Link href={`/candidates?campaignId=${selected.id}`}>View candidates</Link></Button></div>
        {busy && <p className="jd-notice muted" role="status">Processing files individually. Document stages update as records are saved.</p>}
        {rows.length ? <div className="resume-documents">{rows.map((row) => <article aria-label={row.alias} className="jd-criterion" key={row.id}>
          <div className="section-heading"><h3>{row.alias}</h3><Badge>{statuses[row.status] ?? row.status}</Badge></div>
          <p className="muted">{row.filename} · {Math.ceil(row.fileSize / 1024)} KiB</p>
          {row.error && <p className="jd-warning">{resumeMessage(row.error)}</p>}
          <div><Link className="text-link" href={`/candidates/${row.candidateId}`}>View profile</Link></div>
          {!busy && <ResumeControls resume={row} canDelete={canDelete} onChange={() => void refresh()} />}
        </article>)}</div> : <EmptyState icon={Files} title="No resumes uploaded" description="Choose files or load the original synthetic test resumes." />}
      </Card></>}
  </div>;
}
