# Implementation roadmap

Phase 6 Job Posting Studio was scheduled before Phase 5 interview preparation to deliver the buildathon posting and recommendation requirements. One AI request chooses and orders evidence-backed content for the general advertisement and six deterministic platform variants. Channel guidance is curated. Recruiters review, edit, export, and publish manually.

Phase 5 implements interview kits and the human-controlled pipeline. Kits bind to the approved set, candidate extraction and latest completed evidence revision. The model selects scoped references and question intents. The server constructs factual questions and guidance, and rejects invalid references. Phase 5B can reuse the typed services in the API contracts for interview preparation and feedback. The Command Center remains pending.

## 24-hour buildathon plan

The estimates assume one engineer, a single demo deployment, and immediate access to an isolated PostgreSQL instance. Protect the full demo path before expanding secondary views. The first vertical slice is campaign → approved requirement → uploaded resume → validated excerpt → manual shortlist.

Phase 1 implements campaign creation and manual approval. Phase 2 adds job description intelligence and durable approval snapshots. Phase 3 adds bounded parsing and qualification extraction. Phase 4 matches evidence to approved requirements in bounded individual requests and adds recruiter review, comparison, and shortlisting. Phase 5 can use the current evidence profile and recruiter-controlled shortlist. A separate background service remains a contingency for measured runtime or deployment constraints.

| Phase | Time | Work | Exit gate |
| --- | ---: | --- | --- |
| 0. Planning | 2 h | Inspect the workspace, check dependency compatibility, design the product and contracts, estimate work, and define the demo scope. | Review documentation and log environment findings. Stop here for the current request. |
| 1. Foundation and campaign approval | 4 h | Initialize Git and Next locally. Resolve and lock dependencies. Add env checks, Prisma migration and seed, workspace sessions, layout, campaign CRUD, and editable manual requirement sets. Test both human roles. | Clean install without peer overrides, production build, migration to a disposable PostgreSQL database, sign-in and cross-workspace check, and working campaign→approval flow. |
| 2. Job description intelligence | 6 h | Implement Gemini, OpenAI-compatible, and synthetic JD generation, extract verified excerpts, add editable requirements and clarification review, and approve versioned criteria. | Playwright completes synthetic analysis through manual approval. Unit and database tests cover evidence, concurrent runs, staleness, and isolation. Verify live adapters when credentials are available. |
| 3. Resume ingestion and qualification extraction | 4 h | Add synthetic PDF and DOCX upload, bounded parsing, redaction, structured extraction, and a blind candidate workspace. | Process both formats, retry failed work, and inspect verified source excerpts without candidate comparison or matching. |
| 4. Interview and posting studio | 4 h | Add role and candidate interview guides, editable platform variants, channel recommendations, ready-to-copy checks, and provenance labels. Connect both screens to the campaign workflow. | Generate role- and candidate-specific questions, edit a posting and mark it ready, inspect draft provenance, and complete the full Playwright journey. |
| 5. Analytics, export, and demo hardening | 4 h | Add stage/processing counts and a small Recharts dashboard, review CSV, remaining settings controls, synth-only workspace expiry, keyboard checks, and deployment rehearsal. | Verify report safety, workspace isolation, limits, errors, the production build, and the host upload limit. Rehearse end to end with synthetic PDFs and DOCX. |

### Build priorities

1. Deliver the core demo path through approved requirements, mixed-format batch upload, evidence, comparison, shortlist, interview questions, and posting.
2. Keep blind screening, auth scope, provenance, uploads and worker limits, and deletion in the critical path. Implement simpler UI controls and readouts before attempting polished charting or interaction patterns.
3. Time-box elective dark mode, richer analytics, broad filtering, configurable stage order, OCR, object storage, ATS connections, and account onboarding beyond the seeded demo.

## Verification and release evidence

- Add the planned npm scripts in Phase 1. Run `npm run lint`, `npm run typecheck`, `npm run test`, and relevant Playwright journeys after each implementation phase. Run `npm run build` at dependency and release checkpoints. Record command, exit status, and test counts when available.
- In Phase 1, review and install exact resolved versions, verify integrity and licenses, run `npm ci` from the lockfile, inspect npm peer and engine diagnostics, run `npm audit`, generate Prisma Client, and migrate and seed a disposable development database. Record all provider-independent checks before depending on credentials.
- Use Vitest for authorization policies, schema and citation validation, worker leases and retry logic, input limits, and export formatting. Use an isolated PostgreSQL for integration tests covering scoped writes, approvals, deduplication, and deletion. Exercise the full seeded workflow with Playwright, including a permission failure, file error, and a stale approval after a JD edit.
- Distinguish synthetic fixture tests, provider-mocked tests, and actual calls with synthetic inputs to Gemini and OpenAI-compatible endpoints. Verify model-specific structured format, including NVIDIA when an authorized endpoint is available. In the progress log, mark each untested provider path as pending.
- Rehearse the hosted demo from a fresh session. Verify all nine main workflow steps, inspect source locations, and confirm a different demo session cannot see the first session's candidates. Record timings as observations. Treat slow responses and partial batches as expected states with explicit recovery.
- Report changed files and commands with actual outcomes at phase boundaries. Put every unresolved verification item and blocker in [the progress log](PROGRESS.md).

## Risks and dependencies

| Risk or dependency | Trigger | Response |
| --- | --- | --- |
| Package registry or peer constraints | Install cannot resolve or a lockfile requires pre-release or force flags | Use an authorized registry or network-enabled environment. Start from documented stable versions and pin verified compatible patches. |
| Local PostgreSQL unavailable | Docker engine or managed development connection fails | Start a local PostgreSQL service or use an authorized isolated development PostgreSQL instance. Verify migrations and real transactions before starting integration work. |
| No provider key, quota, or schema support | Live smoke calls fail or NVIDIA differs from the configured response format | Keep labelled deterministic fixtures available. Allow an operator to select the supported structured-response mode. Keep live adapter checks pending until healthy. |
| Synthetic fixtures yield weak coverage | All samples produce the same evidence outcome | Author supported, partial and ambiguous cases plus an omitted skill, an invalid file, and a multi-page source. Verify citation locations before rehearsing. |
| Parser failures or hidden personal data | Scans, malformed archives, or redaction boundary failures | Support text-based documents for the buildathon. Report actionable errors and block pages from model evaluation when the redaction gate fails. |
| Stale results or concurrency races | JD changes during work, worker restarts, or owner deletes while processing | Use immutable revisions, version preconditions, job leases, and transaction fences. Test recovery paths against PostgreSQL. |
| Host request limits or timeouts | Selected host caps multipart bodies below 26 MiB or disallows a persistent worker | Select a compatible Node/container host or lower documented upload limits for the deployment. Use PostgreSQL-backed polling with a long-running worker. |
| Time overrun | First cited evidence slips past Phase 2 | Prioritize the smallest usable evidence and comparison views. Use a labelled fixture rehearsal while recovering live calls. Preserve the security gates and spend remaining time on the core flow. |

The buildathon demonstration is ready when a recruiter can create a campaign, approve its requirements, upload mixed-format synthetic resumes, analyse and inspect source evidence, compare candidates, shortlist manually, generate interview questions, and create a platform-specific posting. The demo owner can repeat this from a fresh session with legible provenance and safe handling of failures.

## Phase 7 and 8 release gates

Public submission uses fixture mode and isolated synthetic workspaces. A private rehearsal can choose a configured live provider with bundled synthetic files. Custom synthetic resumes use server-local processing. The release guide covers Node.js 24, Neon pooled and direct URLs, canonical HTTPS origin, health checks, and Vercel request and duration budgets. Live agent verification and hosted smoke tests remain open until a provider and deployment target are available.
