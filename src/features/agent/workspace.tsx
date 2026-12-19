"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge, Card, Select, Textarea } from "@/components/ui/primitives";
import { callApi } from "@/features/resumes/client-api";
import { platformInfo } from "@/features/job-postings/platforms";
import { stageLabels } from "@/features/interviews/pipeline-model";
import { examples, toolLabels } from "./model";
import type { agentWorkspace, getAgentRun } from "./service";

type View = Awaited<ReturnType<typeof agentWorkspace>>;
type Run = Awaited<ReturnType<typeof getAgentRun>>;
const statusLabels = {
  AWAITING_APPROVAL: "Awaiting approval", EXECUTING: "Executing", COMPLETED: "Completed", FAILED: "Stopped", CANCELLED: "Cancelled",
} as const;
const stepLabels = { PENDING: "Pending", RUNNING: "Running", COMPLETED: "Completed", FAILED: "Failed" } as const;

export function AgentWorkspace({ campaigns, campaignId, data }: {
  campaigns: { id: string; title: string }[]; campaignId: string; data: View | null;
}) {
  const router = useRouter();
  const [instruction, setInstruction] = useState("");
  const [selection, setSelection] = useState<string[]>([]);
  const [runs, setRuns] = useState(data?.runs ?? []);
  const [runId, setRunId] = useState(runs[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = runs.find(item => item.id === runId);
  const monitoring = !!run && run.status === "EXECUTING" && (busy || run.steps.some(step => step.status === "RUNNING"));
  function update(value: Run) {
    setRuns(previous => previous.some(item => item.id === value.id)
      ? previous.map(item => item.id === value.id && value.version >= item.version ? value : item)
      : [value, ...previous]);
  }
  useEffect(() => {
    if (!monitoring || !runId) return;
    let live = true;
    const timer = setInterval(() => {
      void callApi<Run>(`/api/v1/agent-runs/${runId}`, { signal: AbortSignal.timeout(5000) }).then(value => { if (live) update(value); }).catch(() => {});
    }, 1250);
    return () => { live = false; clearInterval(timer); };
  }, [monitoring, runId]);
  async function plan() {
    setBusy(true); setError("");
    try {
      const next = await callApi<Run>("/api/v1/agent-runs", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId, instruction, candidateIds: selection }), signal: AbortSignal.timeout(160_000),
      });
      update(next); setRunId(next.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not prepare a plan."); }
    finally { setBusy(false); }
  }
  async function command(first: "approve" | "advance" | "retry" | "cancel") {
    if (!run) return;
    setBusy(true); setError("");
    try {
      let current = run;
      const patch = (action: typeof first, version: number) => callApi<Run>(`/api/v1/agent-runs/${run.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, version }), signal: AbortSignal.timeout(160_000),
      });
      if (first !== "advance") {
        current = await patch(first, current.version);
        update(current);
      }
      for (let i = 0; i < 10 && current.status === "EXECUTING"; i++) {
        const next = await patch("advance", current.version);
        update(next);
        if (next.version === current.version) break;
        current = next;
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The run could not continue.");
      await callApi<Run>(`/api/v1/agent-runs/${run.id}`, { signal: AbortSignal.timeout(5000) }).then(update).catch(() => {});
    } finally { setBusy(false); }
  }
  const successful = run?.steps.filter(step => step.status === "COMPLETED").length ?? 0;
  const totals = run?.steps.reduce((sum, step) => sum + step.elapsedMs, 0) ?? 0;
  const failed = run?.steps.find(step => step.status === "FAILED");
  return <div className="page-stack">
    <div className="posting-layout">
      <Card className="content-card">
        <h2>Plan recruitment work</h2>
        <fieldset className="posting-fields" disabled={busy}>
          <label className="posting-field">Hiring campaign<Select value={campaignId} disabled={!campaigns.length}
            onChange={event => router.push(`/agent?campaignId=${event.target.value}`)}>
            {!campaigns.length && <option value="">No campaigns</option>}
            {campaigns.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
          </Select></label>
          <label className="posting-field">Recruiter instruction<Textarea rows={5} value={instruction} maxLength={1800}
            onChange={event => setInstruction(event.target.value)} /></label>
          <div><h3>Example commands</h3><div className="agent-examples">
            {examples.map(example => <button type="button" className="button button-outline" key={example}
              onClick={() => setInstruction(example)}>{example}</button>)}
          </div></div>
          <details><summary>Candidate scope · {selection.length} selected</summary>
            <p className="muted evidence-spaced">Select up to five. Interviews require one explicit selection. With no selection, evidence tools use the first five processed candidates.</p>
            <div className="agent-candidates">{data?.candidates.map(item => <label key={item.id}>
              <input type="checkbox" checked={selection.includes(item.id)} disabled={!selection.includes(item.id) && selection.length >= 5}
                onChange={event => setSelection(previous => event.target.checked ? [...previous, item.id] : previous.filter(id => id !== item.id))} />
              {" "}{item.alias} · {stageLabels[item.stage]}{item.processed ? "" : " · Resume pending"}
            </label>)}</div>
            {!data?.candidates.length && <p className="muted">No candidates in this campaign.</p>}
          </details>
          <div><Button disabled={!campaignId || instruction.trim().length < 8 || busy} onClick={() => void plan()}>Generate plan</Button></div>
        </fieldset>
        {busy && <p role="status" className="muted evidence-spaced">{monitoring ? "Executing approved tools…" : "Updating agent run…"}</p>}
        {error && <p role="alert" className="jd-warning">{error}</p>}
        {!campaignId && <Button asChild variant="outline"><Link href="/campaigns/new">Create a campaign</Link></Button>}
      </Card>
      <Card className="content-card">
        <div className="section-heading"><div><h2>Execution plan</h2><p>Review the tools and scope before approval.</p></div>
          {run && <Badge>{statusLabels[run.status]}</Badge>}</div>
        {!run ? <p className="muted evidence-spaced">Enter an instruction to prepare a plan.</p> : <>
          <p className="evidence-spaced">{run.instruction}</p>
          <p className="muted evidence-spaced">{run.provider === "fixture" ? "Synthetic demo plan" : "Live AI plan"}
            {run.provider !== "fixture" && ` · ${run.provider === "gemini" ? "Gemini" : "OpenAI-compatible"}`}
            {run.model && ` · ${run.model}`} · JD revision {run.jdRevision}</p>
          <p className="evidence-spaced"><strong>Candidate scope</strong>{" "}
            {run.candidates.length ? run.candidates.join(", ") : "Campaign only"}</p>
          <ol className="agent-timeline evidence-spaced">{run.steps.map((step, index) =>
            <li key={step.tool} className="jd-criterion"><div className="section-heading"><h3>{index + 1}. {toolLabels[step.tool]}</h3>
              <Badge>{stepLabels[step.status]}</Badge></div>
              {step.channel && <p>{platformInfo[step.channel].name}</p>}
              {!!step.elapsedMs && <p className="muted">{(step.elapsedMs / 1000).toFixed(2)} s tool time</p>}
              {step.error && <p role="alert" className="jd-warning">{step.error}</p>}
              {step.results.map((result, resultIndex) => <div className="agent-result" key={resultIndex}>
                <strong>{result.title}</strong>
                {result.lines.map((line, lineIndex) => <p key={lineIndex}>{line}</p>)}
                {result.links.map(link => <Link key={link.href} href={link.href} className="text-link">{link.label}</Link>)}
              </div>)}
            </li>)}</ol>
          <div className="jd-actions evidence-spaced">
            {run.status === "AWAITING_APPROVAL" && <><Button disabled={busy} onClick={() => void command("approve")}>Approve and execute</Button>
              <Button variant="outline" disabled={busy} onClick={() => void command("cancel")}>Cancel plan</Button></>}
            {run.status === "EXECUTING" && <Button disabled={busy} onClick={() => void command("advance")}>
              {run.interrupted ? "Check interrupted execution" : "Continue execution"}</Button>}
            {run.status === "FAILED" && failed?.retryable && !run.recoveryUsed &&
              <Button disabled={busy} onClick={() => void command("retry")}>Retry failed step</Button>}
          </div>
          {run.status === "FAILED" && (run.recoveryUsed || !failed?.retryable) &&
            <p className="muted evidence-spaced">Resolve the reported issue and generate a new plan for any remaining work.</p>}
          {["COMPLETED", "FAILED"].includes(run.status) && <div className="evidence-spaced" role="status">
            <h2>Run summary</h2><p>{successful} of {run.steps.length} tools completed · {(totals / 1000).toFixed(2)} s tool time</p>
          </div>}
        </>}
      </Card>
    </div>
    {!!runs.length && <Card className="content-card">
      <label className="posting-field">Previous agent runs<Select value={runId} disabled={busy}
        onChange={event => { setRunId(event.target.value); setError(""); }}>
        {runs.map(item => <option value={item.id} key={item.id}>{statusLabels[item.status]} · {item.instruction.slice(0, 85)}</option>)}
      </Select></label>
    </Card>}
  </div>;
}
