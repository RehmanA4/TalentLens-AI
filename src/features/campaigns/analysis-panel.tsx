import { Badge, Card } from "@/components/ui/primitives";
import { findingTypes, persistedAnalysisSchema } from "./jd-schema";
import type { AnalysisSnapshot } from "./jd-editor";

export function AnalysisPanel({ analysis }: { analysis: AnalysisSnapshot }) {
  const result = persistedAnalysisSchema.safeParse(analysis?.result);
  return <Card className="content-card jd-analysis" aria-label="Analysis results">
    <div className="section-heading"><div><h2>Analysis results</h2><p>Extracted role details and questions to resolve before approval.</p></div>
      {analysis && <Badge>{analysis.provider === "fixture" ? "Synthetic demo analysis" : "Live AI analysis"}</Badge>}</div>
    {analysis?.status === "STALE" && <p className="jd-warning">These results refer to an earlier description. Reanalyse the current revision to start a new review.</p>}
    {analysis?.status === "FAILED" && <p className="jd-warning">The latest request failed. See the job description editor for recovery details.</p>}
    {!result.success && analysis?.status !== "FAILED" && <p className="jd-notice muted">Results will appear after a successful analysis.</p>}
    {result.success && <div className="jd-result-grid">
      <section><h3>Role overview</h3><p>{result.data.role.summary}</p>
        <dl className="jd-facts">
          {Object.entries({ Title: result.data.role.title, Function: result.data.role.department, Seniority: result.data.role.seniority,
            Employment: result.data.role.employmentType, Location: result.data.role.location })
            .filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        {result.data.role.responsibilities.length > 0 && <><h3>Primary responsibilities</h3>
          <ul className="jd-bullets">{result.data.role.responsibilities.map((item, index) => <li key={index}>{item}</li>)}</ul></>}
      </section>
      <section><h3>Recruiter clarifications</h3>
        {result.data.findings.length ? <ul className="jd-findings">{result.data.findings.map((item, index) => <li key={index}>
          <Badge>{findingTypes[item.type]}</Badge><p>{item.detail}</p>
        </li>)}</ul> : <p className="muted">No clarification findings were returned.</p>}
        {result.data.questions.length > 0 && <><h3>Suggested clarification questions</h3>
          <ul className="jd-bullets">{result.data.questions.map((item, index) => <li key={index}>{item}</li>)}</ul></>}
      </section>
      {result.data.requirements.length > 0 && <details className="jd-original">
        <summary>Original extracted requirements ({result.data.requirements.length})</summary>
        <ul className="jd-bullets">{result.data.requirements.map((item, index) => <li key={index}><strong>{item.title}</strong>
          <blockquote>“{item.excerpt}” <small>Line {item.line}</small></blockquote></li>)}</ul>
      </details>}
    </div>}
  </Card>;
}
