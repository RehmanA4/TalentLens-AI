"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { ArrowRight, Check, Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge, Card, Input, Select, Textarea } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlays";
import { reviewRequirement } from "./actions";
import { categories, criterion, type Criterion } from "./jd-schema";

export type RequirementView = {
  id: string; title: string | null; description: string; category: string; priority: Criterion["priority"];
  origin: "AI_EXTRACTED" | "RECRUITER_CREATED" | "RECRUITER_EDITED";
  sourceExcerpt: string | null; sourceLine: number | null; clarification: string | null; reviewed: boolean;
};

export const originLabel = { AI_EXTRACTED: "AI-extracted", RECRUITER_CREATED: "Recruiter-created", RECRUITER_EDITED: "Recruiter-edited" };

function CriterionForm({ requirement, save, cancel, busy }: {
  requirement?: RequirementView; save: (value: Criterion) => void; cancel: () => void; busy: boolean;
}) {
  const [invalid, setInvalid] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = criterion.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (!parsed.success) { setInvalid(true); return; }
    setInvalid(false);
    save(parsed.data);
  }
  return <form className="form-stack jd-form" onSubmit={submit}>
    <label>Requirement title<Input required name="title" maxLength={160} defaultValue={requirement?.title ?? ""} /></label>
    <label>Requirement description<Textarea required name="description" rows={3} maxLength={500} defaultValue={requirement?.description} /></label>
    <div className="form-columns">
      <label>Category<Select name="category" defaultValue={requirement && requirement.category in categories ? requirement.category : "OTHER"}>
        {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</Select></label>
      <label>Priority<Select name="priority" defaultValue={requirement?.priority ?? "REQUIRED"}>
        <option value="REQUIRED">Required</option><option value="PREFERRED">Preferred</option></Select></label>
    </div>
    {invalid && <p role="alert" className="form-error">Fill in each field with a valid requirement.</p>}
    <div className="jd-actions"><Button type="submit" disabled={busy}>Save requirement</Button>
      <Button type="button" variant="ghost" onClick={cancel} disabled={busy}>Cancel</Button></div>
  </form>;
}

export function ReviewPanel({ campaignId, jdRevision, draft, archived, availableAnalysis }: {
  campaignId: string; jdRevision: number;
  draft: { id: string; version: number; sourceProvider: string | null; requirements: RequirementView[] } | null;
  archived: boolean; availableAnalysis: string | null;
}) {
  const [category, setCategory] = useState("");
  const [priority, setPriority] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, startTransition] = useTransition();
  const requirements = draft?.requirements ?? [];
  const filtered = requirements.filter((item) => (!category || item.category === category) && (!priority || item.priority === priority));
  const reviewed = requirements.filter((item) => item.reviewed).length;
  const token = draft ? { setId: draft.id, version: draft.version } : null;

  async function mutate(command: object, success?: string) {
    setError("");
    startTransition(async () => {
      try {
        const response = await reviewRequirement(campaignId, { ...command, draft: token });
        if (response.error) setError(response.error);
        else {
          setEditing(null);
          if (success) toast.success(success);
        }
      } catch {
        setError("The review could not be saved. Try again.");
      }
    });
  }

  return <Card className="content-card" aria-label="Requirement review">
    <div className="section-heading"><div><h2>Review requirements</h2><p>Review each criterion before approving the complete set.</p></div>
      {draft && <Badge>{reviewed} of {requirements.length} reviewed</Badge>}</div>
    {error && <p className="form-error jd-notice" role="alert">{error}</p>}
    {draft?.sourceProvider && <p className="muted jd-notice">Draft source: {draft.sourceProvider === "fixture" ? "Synthetic demo analysis" : "Live AI analysis"}</p>}
    {!draft && <p className="muted jd-notice">Analyse the current description or add a requirement to start a review draft.</p>}
    <div className="jd-actions jd-review-actions">
      {!archived && <Button type="button" variant="outline" onClick={() => setEditing("new")} disabled={busy || requirements.length >= 12}><Plus size={16} /> Add requirement</Button>}
      {!archived && availableAnalysis && <ConfirmDialog title={draft ? "Replace draft from analysis" : "Use extracted requirements"}
        detail="This applies the latest extracted requirements to the review draft. Existing approvals are retained."
        action={() => mutate({ action: "import", analysisId: availableAnalysis }, "Extracted requirements loaded")} disabled={busy} />}
    </div>
    {editing === "new" && <CriterionForm key="new" busy={busy} cancel={() => setEditing(null)}
      save={(value) => void mutate({ action: "add", value, jdRevision }, "Requirement added")} />}
    {requirements.length > 0 && <>
      <div className="form-columns jd-filters">
        <label>Filter by category<Select value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">All categories</option>{Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</Select></label>
        <label>Filter by priority<Select value={priority} onChange={(event) => setPriority(event.target.value)}>
          <option value="">All priorities</option><option value="REQUIRED">Required</option><option value="PREFERRED">Preferred</option></Select></label>
      </div>
      {!filtered.length && <p className="muted jd-notice">No requirements match these filters.</p>}
      <div className="jd-criteria">{filtered.map((item) => <article key={item.id} aria-label={item.title ?? item.description} className="jd-criterion">
        <div className="section-heading"><h3>{item.title ?? item.description}</h3><Badge>{item.reviewed ? "Reviewed" : "Needs review"}</Badge></div>
        <div className="jd-tags"><Badge>{item.priority.toLowerCase()}</Badge><Badge>{categories[item.category as keyof typeof categories] ?? item.category}</Badge>
          <span className="muted">{originLabel[item.origin]}</span></div>
        {item.title && <p>{item.description}</p>}
        {item.sourceExcerpt && <blockquote>“{item.sourceExcerpt}” <small>Job description · line {item.sourceLine}</small></blockquote>}
        {item.clarification && <p className="jd-warning">Clarify: {item.clarification}</p>}
        {editing === item.id ? <CriterionForm key={item.id} requirement={item} busy={busy} cancel={() => setEditing(null)}
          save={(value) => void mutate({ action: "edit", id: item.id, value }, "Requirement updated")} />
          : !archived && <div className="jd-actions">
            {!item.reviewed && <Button type="button" variant="outline" disabled={busy} onClick={() => void mutate({ action: "review", id: item.id })}><Check size={16} /> Approve requirement</Button>}
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setEditing(item.id)}>Edit</Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => void mutate({ action: "remove", id: item.id }, "Requirement removed")}>Remove</Button>
          </div>}
      </article>)}</div>
      {!archived && <div className="jd-actions jd-review-actions"><ConfirmDialog primary title="Approve reviewed requirements"
        detail={`Approve all ${requirements.length} reviewed requirements for job description revision ${jdRevision}? This saves a new approved snapshot for resume processing.`}
        action={() => mutate({ action: "approve" }, "Requirement set approved")} disabled={busy || reviewed !== requirements.length} /></div>}
    </>}
  </Card>;
}

export function ApprovedPanel({ approved, revision, ready, campaignId }: {
  approved: { revision: number; jdRevision: number; sourceProvider: string | null; requirements: RequirementView[] }; revision: number; ready: boolean; campaignId: string;
}) {
  return <Card className="content-card" aria-label="Approved campaign">
    <div className="section-heading"><div><h2>Approved requirements</h2><p>Set {approved.revision} · job description revision {approved.jdRevision}</p></div>
      <Badge>{approved.jdRevision !== revision ? "Previous approval" : "Approved"}</Badge></div>
    {approved.jdRevision !== revision && <p className="jd-warning">The job description changed after approval. The previous set remains available while you review a replacement.</p>}
    {approved.sourceProvider && <p className="muted jd-notice">Original draft source: {approved.sourceProvider === "fixture" ? "Synthetic demo analysis" : "Live AI analysis"}</p>}
    <ul className="requirement-list">{approved.requirements.map((item) => <li key={item.id}>
      <div><strong>{item.title ?? item.description}</strong>{item.title && <p>{item.description}</p>}
        {item.sourceExcerpt && <blockquote>“{item.sourceExcerpt}” <small>Line {item.sourceLine}</small></blockquote>}</div>
      <Badge>{item.priority.toLowerCase()}</Badge>
    </li>)}</ul>
    {ready && <div className="jd-ready"><Check size={19} aria-hidden /><div><strong>Campaign ready for resume processing.</strong>
      <p className="muted">Your approved set will be used to review resumes.</p></div>
      <Button asChild variant="outline"><Link href={`/resumes?campaignId=${campaignId}`}>Open resume workspace <ArrowRight size={16} /></Link></Button></div>}
  </Card>;
}
