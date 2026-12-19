"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FileText, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, Input, Select, Textarea } from "@/components/ui/primitives";
import { ConfirmDialog, Dialog } from "@/components/ui/overlays";
import { sampleJd } from "./jd-sample";
import { analysisErrors } from "@/lib/ai/errors";
import type { analysisSnapshot } from "./jd-analysis";

export type AnalysisSnapshot = Awaited<ReturnType<typeof analysisSnapshot>>;
export type CampaignFields = {
  id: string; title: string; company: string; department: string; location: string; employmentType: string;
  jobDescription: string; jdRevision: number; updatedAt: string; status: string;
};
const phases: Record<string, string> = {
  PREPARING: "Preparing saved job description",
  REQUESTING: "Requesting structured analysis",
  VALIDATING: "Validating output and excerpts",
  SAVING: "Saving verified results",
};

async function request(url: string, method: string, data: object, signal?: AbortSignal) {
  const response = await fetch(url, {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data), signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error?.message ?? "The operation could not be completed. Try again.");
  }
}

export function JdEditor({ campaign, analysis, provider, canDelete }: {
  campaign: CampaignFields; analysis: AnalysisSnapshot; provider: { label: string; configured: boolean; fixture: boolean }; canDelete: boolean;
}) {
  const router = useRouter();
  const [description, setDescription] = useState(campaign.jobDescription);
  const [phase, setPhase] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "analysis" | "archive" | "delete" | null>(null);
  const [error, setError] = useState("");
  const [deletedTitle, setDeletedTitle] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const analysisAbort = useRef<AbortController | null>(null);
  const path = `/api/v1/campaigns/${campaign.id}`;
  const isRunning = busy === "analysis" || analysis?.status === "ANALYSING";
  const archived = campaign.status === "CLOSED";
  const descriptionChanged = description.trim() !== campaign.jobDescription;

  useEffect(() => {
    if (!isRunning) return;
    const controller = new AbortController();
    const poll = async () => {
      try {
        const response = await fetch(`${path}/analysis`, { signal: controller.signal });
        if (!response.ok) return;
        const { data } = await response.json() as { data: AnalysisSnapshot };
        if (data?.status === "ANALYSING") setPhase(data.phase);
        else if (!analysisAbort.current && !controller.signal.aborted) router.refresh();
      } catch { /* The original analysis request provides its actionable error. */ }
    };
    const timer = window.setInterval(() => { void poll(); }, 800);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [isRunning, path, router]);

  async function transact(operation: NonNullable<typeof busy>, action: () => Promise<void>, success?: string) {
    setError("");
    setBusy(operation);
    try {
      await action();
      if (success) toast.success(success);
      if (operation === "delete") router.push("/campaigns");
      else router.refresh();
    } catch (failure) {
      const message = failure instanceof Error && failure.name !== "AbortError" ? failure.message : "Analysis cancelled.";
      setError(message);
      if (operation === "analysis") router.refresh();
    } finally {
      setBusy(null);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    void transact("save", () => request(path, "PATCH", { ...values, action: "edit", updatedAt: campaign.updatedAt }), "Campaign saved");
  }

  function analyse() {
    if (analysisAbort.current) return;
    const controller = new AbortController();
    analysisAbort.current = controller;
    setPhase("PREPARING");
    void transact("analysis", async () => {
      try { await request(`${path}/analyse-jd`, "POST", { jdRevision: campaign.jdRevision }, controller.signal); }
      finally { analysisAbort.current = null; }
    }, "Analysis ready for review");
  }

  const storedError = analysis?.status === "FAILED" && analysis.errorCode &&
    analysisErrors[analysis.errorCode as keyof typeof analysisErrors];
  return <Card className="content-card jd-editor" aria-label="Job description editor">
    <div className="section-heading"><div><h2>Job description</h2><p>Save role details before analysing the description.</p></div><Badge>Revision {campaign.jdRevision}</Badge></div>
    <form className="form-stack jd-form" onSubmit={save}>
      <fieldset className="form-stack" disabled={Boolean(busy) || archived}>
        <div className="form-columns">
          <label>Job title<Input name="title" defaultValue={campaign.title} minLength={2} maxLength={160} required /></label>
          <label>Company<Input name="company" defaultValue={campaign.company} minLength={2} maxLength={120} required /></label>
          <label>Department<Input name="department" defaultValue={campaign.department} minLength={2} maxLength={120} required /></label>
          <label>Location<Input name="location" defaultValue={campaign.location} minLength={2} maxLength={160} required /></label>
        </div>
        <label>Employment type<Select name="employmentType" defaultValue={campaign.employmentType}>
          <option value="FULL_TIME">Full-time</option><option value="PART_TIME">Part-time</option><option value="CONTRACT">Contract</option><option value="INTERNSHIP">Internship</option>
        </Select></label>
        <label>Job description<Textarea name="jobDescription" rows={9} value={description} onChange={(event) => setDescription(event.target.value)}
          minLength={20} maxLength={20_000} required aria-describedby="jd-length" /></label>
        <div className="jd-editor-foot"><span id="jd-length" className="muted">{description.length.toLocaleString("en-US")} / 20,000 characters</span>
          <Button type="button" variant="ghost" onClick={() => setDescription(sampleJd)}><FileText size={16} /> Use synthetic sample description</Button></div>
        {!archived && <div className="jd-actions">
          <Button type="submit" variant="outline">{busy === "save" ? "Saving…" : "Save campaign"}</Button>
          <Button type="button" onClick={analyse} disabled={descriptionChanged || isRunning || !provider.configured}><Sparkles size={16} />
            {analysis && analysis.status !== "FAILED" ? (provider.fixture ? "Reanalyse synthetic sample" : "Reanalyse with AI") : (provider.fixture ? "Analyse synthetic sample" : "Analyse with AI")}</Button>
        </div>}
      </fieldset>
    </form>
    {!archived && <p className="jd-provider muted">{descriptionChanged ? "Save the edited description to analyse this revision." :
      provider.configured ? provider.label : analysisErrors.CONFIG_MISSING}</p>}
    {isRunning && <div className="jd-pending" role="status"><span>{phases[phase ?? analysis?.phase ?? "PREPARING"]}</span>
      {busy === "analysis" && <Button type="button" variant="ghost" onClick={() => analysisAbort.current?.abort()}>Cancel analysis</Button>}</div>}
    {(error || storedError) && <p className="form-error jd-notice" role="alert">{error || storedError}</p>}
    <div className="jd-campaign-actions">
      {!archived && <ConfirmDialog title="Archive campaign" detail="Archiving closes the campaign to new changes and keeps all descriptions and requirements."
        action={() => transact("archive", () => request(path, "PATCH", { action: "archive", updatedAt: campaign.updatedAt }), "Campaign archived")} disabled={Boolean(busy)} />}
      {canDelete && <Dialog.Root open={deleteOpen} onOpenChange={setDeleteOpen}>
        <Dialog.Trigger asChild><Button type="button" variant="ghost" disabled={Boolean(busy)}><Trash2 size={16} /> Delete campaign</Button></Dialog.Trigger>
        <Dialog.Portal><Dialog.Overlay className="overlay" /><Dialog.Content className="confirm-dialog">
          <Dialog.Title>Delete campaign</Dialog.Title><Dialog.Description className="muted">Permanently delete this campaign and its related records. Enter “{campaign.title}” to confirm.</Dialog.Description>
          <form className="form-stack jd-form" onSubmit={(event) => {
            event.preventDefault();
            void transact("delete", async () => {
              await request(path, "DELETE", { title: deletedTitle, updatedAt: campaign.updatedAt });
              setDeleteOpen(false);
            }, "Campaign deleted");
          }}>
            <label>Confirm campaign title<Input value={deletedTitle} onChange={(event) => setDeletedTitle(event.target.value)} maxLength={160} /></label>
            {error && <p role="alert" className="form-error">{error}</p>}
            <div className="dialog-actions"><Dialog.Close asChild><Button type="button" variant="outline">Cancel</Button></Dialog.Close>
              <Button type="submit" disabled={deletedTitle !== campaign.title || busy === "delete"}><Trash2 size={16} /> Delete permanently</Button></div>
          </form>
        </Dialog.Content></Dialog.Portal>
      </Dialog.Root>}
    </div>
  </Card>;
}
