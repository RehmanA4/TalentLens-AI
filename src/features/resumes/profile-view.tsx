"use client";

import { useRef, useState } from "react";
import { Badge, Card, Select } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { gapLabels, sectionLabels } from "./qualification-schema";
import type { getCandidate } from "./read-model";
import { EvidenceProfile, type CandidateEvidence } from "@/features/evidence/profile";

const detailLabel: Record<string, string> = {
  organization: "Organization", startDate: "Start", endDate: "End", issuer: "Issuer",
  issueDate: "Issued", expiryDate: "Expires", skillCategory: "Skill category",
  technologies: "Technologies", responsibilities: "Responsibilities", achievements: "Achievements",
};

export function ProfileView({ candidate, evidence }: { candidate: Awaited<ReturnType<typeof getCandidate>>; evidence: CandidateEvidence }) {
  const [ordinal, setOrdinal] = useState(candidate.sources[0]?.ordinal ?? 0);
  const [quote, setQuote] = useState("");
  const evidenceView = useRef<HTMLElement>(null);
  const source = candidate.sources.find((item) => item.ordinal === ordinal);
  const position = source?.text.indexOf(quote) ?? -1;
  function inspect(index: number, passage: string) {
    setOrdinal(index); setQuote(passage);
    evidenceView.current?.scrollIntoView({ block: "start" });
    evidenceView.current?.focus({ preventScroll: true });
  }
  const location = (block: { page: number | null; paragraph: number | null }) =>
    block.page ? `Page ${block.page}` : block.paragraph ? `Paragraph ${block.paragraph}` : "Source excerpt";

  return <div className="page-stack">
    <Card className="content-card">
      <div className="section-heading"><div><h2>Documented profile</h2>
        <p>Qualifications and claims are documented in the resume. They have not been independently verified.</p></div>
        {candidate.provenance && <Badge>{candidate.provenance.provider === "fixture" ? "Synthetic demo extraction" : candidate.provenance.provider === "local_synthetic" ? "Local synthetic extraction" : "Live AI extraction"}</Badge>}</div>
      <p className="jd-notice">{candidate.profile?.summary ?? "No professional summary was documented by this extraction."}</p>
      {candidate.profile?.titles.length ? <p className="jd-notice"><strong>Documented titles</strong> · {candidate.profile.titles.join(", ")}</p> : null}
      {candidate.provenance && <p className="muted jd-notice">{candidate.provenance.version}{candidate.provenance.model ? ` · ${candidate.provenance.model}` : ""}</p>}
      {candidate.contact && <p className="jd-notice"><strong>Resume contact</strong> · {[candidate.contact.name, candidate.contact.email].filter(Boolean).join(" · ") || "Not documented"}</p>}
    </Card>
    <EvidenceProfile initial={evidence} inspect={inspect} />
    {candidate.profile && <Card className="content-card"><h2>Information requiring verification</h2>
      {candidate.profile.gaps.length ? <ul className="jd-bullets">{candidate.profile.gaps.map((item) => <li key={item}>{gapLabels[item]}</li>)}</ul> :
        <p className="muted">The extraction reported no specific gaps. Resume claims still require normal recruiter verification.</p>}
    </Card>}
    <div className="profile-grid">
      {(Object.entries(sectionLabels) as [keyof typeof sectionLabels, string][]).map(([category, label]) => {
        const qualifications = candidate.qualifications.filter((item) => item.category === category);
        return <Card className="content-card" key={category}><h2>{label}</h2>
          {!qualifications.length && <p className="muted">{candidate.profile ? "Not documented in this extraction." : "Awaiting qualification extraction."}</p>}
          <div className="resume-documents">{qualifications.map((item) => {
            const reference = candidate.sources.find((block) => block.ordinal === item.sourceOrdinal);
            const facts = item.details && typeof item.details === "object" && !Array.isArray(item.details) ?
              Object.entries(item.details).filter(([key, value]) => key in detailLabel && (typeof value === "string" || Array.isArray(value) && value.length)) : [];
            return <article className="jd-criterion" key={item.id}>
              <div className="section-heading"><h3>{item.title ?? item.description}</h3>
                <Badge>{item.verification === "DOCUMENTED" ? "Documented in resume" : "Requires verification"}</Badge></div>
              {item.description !== item.title && <p>{item.description}</p>}
              {!!facts.length && <dl className="jd-facts">{facts.map(([key, value]) =>
                <div key={key}><dt>{detailLabel[key]}</dt><dd>{Array.isArray(value) ? value.join(" · ") : String(value)}</dd></div>)}</dl>}
              {item.sourceQuote && reference && <><blockquote>“{item.sourceQuote}” <small>{location(reference)}</small></blockquote>
                <div><Button type="button" variant="outline" onClick={() => inspect(reference.ordinal, item.sourceQuote!)}>Inspect source</Button></div></>}
            </article>;
          })}</div>
        </Card>;
      })}
    </div>
    <section ref={evidenceView} tabIndex={-1} className="surface content-card source-viewer" aria-label="Source evidence viewer">
      <div className="section-heading"><div><h2>Source evidence</h2><p>Canonical text with personal information reduced during preprocessing.</p></div></div>
      {source ? <><label className="resume-picker">Source location<Select value={ordinal} onChange={(event) => {
        setOrdinal(Number(event.target.value)); setQuote("");
      }}>{candidate.sources.map((item) => <option value={item.ordinal} key={item.ordinal}>{location(item)}</option>)}</Select></label>
        <p className="preformatted resume-source-text">{position >= 0 && quote ? <>
          {source.text.slice(0, position)}<mark>{quote}</mark>{source.text.slice(position + quote.length)}</> : source.text}</p>
      </> : <p className="muted jd-notice">There is no extracted text to display for this resume.</p>}
    </section>
  </div>;
}
