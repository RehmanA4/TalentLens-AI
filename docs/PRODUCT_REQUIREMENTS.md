# Product requirements

Phase 4 supports candidate discovery in upload order, recruiter-selected filters, comparison of up to three candidates, and manual review and shortlist reversal. Evidence follows the exact approved revision. Review notes remain separate from AI evidence.

## Problem and outcome

A recruiter needs to turn a role description and a pile of resumes into an evidence-backed review. TalentLens AI helps the recruiter agree on criteria first, see what each resume documents, and decide whom to advance. The same campaign can produce interview questions and a posting tailored to its publishing channel.

The buildathon release is a synthetic-data demonstration for a recruiter managing one campaign through this workflow. Use isolated workspaces with an owner and reviewer role model. Account provisioning and multi-workspace switching can follow the initial release. People may sit in more than one workspace in the schema, while the first UI resolves one active workspace from the session.

## Workflow and acceptance

| ID | Recruiter outcome | Acceptance |
| --- | --- | --- |
| TL-01 | Create and define a role | Save a campaign and job description. Generate editable draft requirements with essential or preferred priority. Manually add or revise criteria. Explicitly approve the current set before starting a qualification run. |
| TL-02 | Ingest a batch | Select multiple text-based PDFs and DOCX files. Show accepted, duplicate, and invalid files individually. Show progress, partial completion, useful errors, and per-item retry where applicable. |
| TL-03 | Review qualifications | Show one result per approved requirement for each successfully analysed candidate. A supported or partially supported result has a source excerpt with a page or paragraph reference when available. Show pending, failed, and stale analyses separately from evidence status. |
| TL-04 | Compare candidates | Choose two or three candidates from the same campaign. Align columns to one approved criteria revision and show status and evidence per row. Preserve the selection order and identify unavailable or stale results. |
| TL-05 | Manage the pipeline | Every new candidate starts in Intake. A recruiter explicitly moves candidates through Intake, In Review, Shortlisted, Interview, Offer, Hired, or Closed. Persist actor, before and after stage, and timestamp. Allow deliberate corrections. |
| TL-06 | Prepare interviews | Generate role-specific questions tied to approved requirements. A candidate-specific guide may use validated evidence or uncertainty from that candidate’s current run. Show the question, the requirement it probes, and what to listen for. Allow recruiter editing and copying. |
| TL-07 | Draft and adapt a posting | Generate an editable role posting, per-platform variants, and channel recommendations with reasons. Start with a general job board, LinkedIn, and a company careers page as targets. Use facts supplied by the recruiter and flag unknowns for review. Provide a copyable, recruiter-approved version. |
| TL-08 | Track and export review | Show counts by manually recorded stage and current processing state. Export an on-demand CSV of the current review, with criteria revision, criteria-level outcomes, locators, and provenance. Use the same permissions and identity projection as the UI. |
| TL-09 | Manage privacy | Default to blind review. Apply workspace privacy settings to list, detail, comparison, and export. In private rehearsal, a recruiter can supply or clear a display name while blind mode is off. Let an owner permanently delete a candidate and their derived data. |
| TL-10 | Understand provenance | Label live and fixture results wherever draft requirements, evidence, interview questions, or postings appear. Explain actionable parsing and provider errors. Make a switch to a fixture run explicit. |

### Evidence statuses

| Status | Meaning |
| --- | --- |
| Supported by resume evidence | A source excerpt addresses all parts of the approved requirement. The excerpt establishes what the resume says. |
| Partially supported | A source excerpt documents some parts of a requirement or indicates relevant experience at an unclear scope. State which part remains undocumented. |
| Not documented | A successful run found no usable evidence for this requirement in the reviewed resume. The candidate may still have the skill. |
| Requires verification | Available source material is ambiguous, conflicting, or insufficient to establish the claim. Suggest a job-related follow-up when helpful. |

Candidates appear in a stable intake order by default. Recruiters can filter by stage or by evidence status for a selected requirement. Candidate-level scores, automatic rankings, personality predictions, and model-triggered pipeline decisions are outside the product.

## Screens

| Screen | Primary interaction |
| --- | --- |
| Dashboard | Open active campaigns and view stage and processing counts with chart and table views. |
| Hiring campaigns | Browse and filter campaigns, open a campaign, or create one. |
| Create campaign | Set title and role context, paste the description, and save a draft. |
| Job description analysis | Generate or enter requirements, edit and prioritize them, then approve the intended revision. |
| Batch resume upload | Select files, review per-file validation and progress, and retry eligible items. |
| Candidate review workspace | Filter by requirement and stage, select candidates for comparison, and open evidence. |
| Candidate detail | Read evidence and source locations, view run provenance, change stage, and access interview prep. |
| Candidate comparison | Compare two or three candidate columns against a common set of requirements. |
| Recruitment pipeline | View stage counts and manually move candidates with a keyboard-accessible action. |
| Interview preparation | Generate, review, edit, and copy a role or candidate interview guide. |
| Job posting studio | Edit campaign facts, generate variants, review rationale, mark ready, and copy. |
| Settings | View workspace and AI mode, manage blind screening as an owner, and review data handling. Candidate deletion is available on candidate detail. |

Use a light navy-and-indigo theme, responsive layouts, a collapsible sidebar, clear typographic hierarchy, and consistent spacing. Use visible focus, color-independent labels, accessible upload and stage controls, and plain-text equivalents for charts. Pair skeleton states with loading status, anchor errors beside the affected item, and use toasts for confirmations. Dark mode can follow the core demo workflow.

## Demo script and synthetic inputs

The following role brief describes the eventual campaign walkthrough. The Phase 2 campaign editor has a separate bundled synthetic JD matched to its deterministic analysis fixture. Phase 3 ships eight original PDF and DOCX resumes with verified source locations. The candidate briefs below describe examples for later requirement review.

> **Platform Software Engineer | Harborlight Systems**
>
> Join a small platform team building internal tools for logistics operations. Own TypeScript APIs that persist data in PostgreSQL and build staff-facing workflows in React. Write automated tests for API behavior and collaborate with operations teammates to diagnose production incidents. Hands-on PostgreSQL query tuning is preferred. The role is full-time and remote. The hiring team will supply eligible locations, compensation, and an application URL before publication.

| Candidate alias | Planned file | Original resume content to include |
| --- | --- | --- |
| C-001 | PDF | “Built three TypeScript REST endpoints for dispatch exceptions using PostgreSQL transactions.” “Added Vitest integration tests for duplicate dispatch requests.” Add concrete React workflow evidence. |
| C-002 | DOCX | “Built a React exception queue used by 12 warehouse coordinators.” “Supported a PostgreSQL migration by documenting slow reports.” Leave the candidate’s ownership of query optimization unclear. |
| C-003 | PDF | “Helped resolve shipment status incidents alongside the operations team.” Include a TypeScript CLI project and omit API testing evidence. |

Approve criteria for TypeScript API development, React staff workflows, API testing, incident collaboration, and preferred PostgreSQL query tuning. Upload all three files, open a cited excerpt, compare C-001 and C-002, manually shortlist one candidate, generate their questions, and create a job-board variant. Fill in the synthetic posting facts before marking the posting ready. Fixture playback uses explicitly labelled expected outputs for these inputs. A configured provider run has its own provenance and may return different outcomes.
