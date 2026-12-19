# Architecture

## Phase 5B agent orchestration

The planner sees the recruiter instruction, campaign approval availability and candidate counts. Zod accepts a sequence of at most six distinct allowlisted tools and an optional posting channel. The server binds the campaign, approved revision, and up to five candidate IDs. The provider receives no resume text or candidate identities at planning time.

An approved `AgentRun` persists the plan, candidate scope, provenance, approval and step results. Each request claims the next unit with a version check and a bounded lease. Batch evidence gets one candidate per request. Completed evidence is reused. An expired in-flight claim stops the run with an uncertain-outcome warning. One recruiter-initiated recovery is available for recognized failures. The registry uses the existing scoped services, and supplies no stage, decision, ranking or publishing tools.

## Phase 5 interview intelligence

Interview generation sends numbered approved requirements, assessment statuses and redacted citations to the shared AI provider. The strict response contains question intents and references. Server templates turn those references into open, job-related questions without new candidate claims. The kit stores the original output and recruiter edits separately. Foreign keys scope the kit to its source document and approved requirement set. Deleting source data removes dependent kits.

Interview feedback is append-only and stored separately from resume evidence. Pipeline mutations act on the existing candidate stage, validate transitions and check the candidate version in a transaction with the audit event. Feedback completion and recorded recruiter decisions allow explicit later transitions. Provider operations never write candidate stages.

## Phase 6 job postings

Posting generation sends a bounded catalog of eligible job-description excerpts and approved requirements to the shared provider. The structured response can select existing passages and order the approved items. Exact supplied details and checked requirement descriptions enter server-rendered text formats, with no provider-generated salary, benefit, condition, or URL fields. The recommendation engine uses curated channel guidance and supplied role, audience, experience, location, company context, and employment type.

Each generation inserts a separate `JobPosting` draft. It records source approvals, model provenance, original variants and recruiter edits. Completion rechecks campaign state after the provider returns. Draft edits compare the last observed timestamp to protect concurrent edits. Stale drafts remain visible in history.

## Phase 4 requirement evidence

An evidence run reuses `QualificationRun` with purpose `REQUIREMENT_MATCH`. It binds the workspace, candidate, resume, and immutable approved requirement set. PostgreSQL advisory locking bounds active runs. Completion reacquires the campaign lock and checks the approval and lease before committing each requirement’s evidence status, citations, provenance, and audit events. A later approval or changed JD makes old results stale. Historical rows stay in PostgreSQL and are excluded from the current matrix and comparison.

The shared AI adapter receives the approved criteria and numbered redacted passages. The schema requires one approved requirement ID, evidence status, and up to three supplied citation IDs per criterion. The server checks exact coverage and citation scope and derives qualification links, source offsets, and neutral explanations. Invalid structured output can trigger one repair request to the same live provider within the original deadline. If the approved criterion still carries a clarification, even a grounded positive finding remains open for verification. The lexical check screens for obvious mismatches. Recruiters assess semantic scope from the source.

The browser uses bounded individual requests and can stop submitting pending candidates. The server persists results, failures, and leases for retry. There are no background promises after the response. Recruiter commands write review notes and shortlist changes separately.

## Implemented Phase 3 resume ingestion

Each upload is a bounded binary request. The server checks the format, computes a SHA-256 digest for campaign-scoped deduplication, reserves a PostgreSQL lease, and creates a neutral candidate ID. PDF.js reads PDF text page by page. Yauzl preflights DOCX archives and Saxes reads paragraphs, including paragraphs nested inside tables. The DOCX path reads the main OOXML document directly so it can record paragraph ordinals without converting to HTML or following relationships. Both run in a bounded Node worker thread. [PDF.js Node example](https://github.com/mozilla/pdf.js/blob/master/examples/node/getinfo.mjs) · [Yauzl](https://github.com/thejoshwolfe/yauzl) · [Saxes](https://github.com/lddubeau/saxes)

The app persists sanitized source blocks with page or paragraph references and keeps limited contact data in a separate record. Original bytes stay in request and parser memory. A second request acquires a processing lease and uses the Phase 2 provider abstraction with a resume-specific prompt and Zod schema. PostgreSQL serializes lease acquisition and bounds parsing and qualification operations together. Processing leases recover interrupted runs without storing background promises or requiring a job service.

Qualification rows store structured skills, work, projects, certifications, and education with verified source excerpts. The server validates the reported source block and quote, and requires structured details to appear in that quote. Unsupported rows are omitted with an information-gap flag. Run metadata records the approved snapshot, provider, model and extraction version. Profile rendering identifies resume statements as documented claims or needing verification. The canonical source viewer shows redacted text and highlights the stored excerpt.

Phase 3 reuses `ResumeDocument`, `ResumeSegment`, `Candidate`, `CandidateContact`, `QualificationRun`, and `CandidateQualification`. It adds processing leases, counters, and extraction-specific metadata. Requirement evidence remains a separate Phase 4 concern. Qualification processing is allowed only for the registered synthetic corpus, including in private live rehearsal.

## Implemented Phase 2 JD workflow

One Next.js application serves the campaign workspace and makes bounded server-side requests through `src/lib/ai/provider.ts`. The Gemini adapter sends `generateContent` REST requests with native schema output. The OpenAI-compatible adapter sends synchronous `chat/completions` requests using native schema output or JSON-object mode. The deterministic fixture adapter returns original data for the bundled synthetic JD. All paths run through Zod and source-text validation before persistence. Live failures retain their provider and error state. [Gemini structured output](https://ai.google.dev/gemini-api/docs/structured-output) · [OpenAI structured output](https://developers.openai.com/api/docs/guides/structured-outputs) · [NVIDIA LLM API](https://docs.api.nvidia.com/nim/reference/llm-apis)

`JobDescriptionAnalysis` stores revision, provider, model, phase, bounded structured result, and a safe error code. An analysis lease and campaign row lock serialize reservations. The HTTP request executes outside the transaction. Completion reacquires the lock to verify the current revision, then atomically commits the result, audit event, and a new review draft if none exists. A later successful analysis keeps existing draft edits until the recruiter explicitly imports its criteria.

`RequirementSet` provides a versioned draft and immutable approved snapshots. The application checks draft versions on every review mutation. Every criterion must be individually reviewed before final approval. Quoted evidence carries its original source line. Material recruiter edits clear the AI excerpt rather than misattributing it. Readiness checks the current job description revision against the most recent approved set. The Phase 2 migration adds compatible defaults for existing Phase 1 records.

## Runtime and dependencies

Phase 1 deploys one Next.js Node process and one PostgreSQL database. There is no worker or broker. Future MVP intake will use bounded request-scoped processing with persisted document and run states. Consider a PostgreSQL-backed worker only if observed job duration or host timeouts exceed what the one-process design can support. The queue and lease design below is the Phase 0 contingency.

Phase 1 uses the existing PostgreSQL 16 image locally, Prisma 7 with its PostgreSQL adapter, and a hot-reload-safe pool of five connections per process. The app is compatible with a hosted PostgreSQL URL. It uses Zod for server-only settings, App Router server actions for forms, and Route Handlers for health and campaign access. The released migration includes tenant-scoped foreign keys, separate candidate contact data, requirement snapshots, canonical resume segments, and quote references. The Phase 1 stage values are `UPLOADED`, `UNDER_REVIEW`, `SHORTLISTED`, `INTERVIEW`, `HIRED`, and `NOT_PROCEEDING`. Evidence values are `SUPPORTED`, `PARTIALLY_SUPPORTED`, `NOT_DOCUMENTED`, and `REQUIRES_VERIFICATION`.

Sessions use random opaque cookies with a server-side keyed digest. Each session references a workspace membership, and the server checks membership and expiration before loading workspace records. Campaign and criteria writes are transactional and audited. Foundation code lives under `src/app`, `src/components`, `src/features/campaigns`, and `src/lib`. [The progress log](PROGRESS.md) records the installed package versions.

The table preserves the Phase 0 dependency research. The current application uses the versions recorded in the lockfile and progress log. Parser dependencies remain deferred.

| Area | Baseline and compatibility decision |
| --- | --- |
| Runtime and package manager | Node.js 24 LTS and npm 11. Use the installed 24.21.0 and 11.19.0 as the local baseline and pin the runtime line in CI. |
| Framework | Next.js 16.5.3 App Router, React and React DOM 19.3.1. Next's reported React and React DOM peer ranges accept stable React 19. Use matching Next ESLint config. [Next npm metadata](https://registry.npmjs.org/next/latest) · [React npm metadata](https://registry.npmjs.org/react/latest) · [Next installation](https://nextjs.org/docs/app/getting-started/installation) |
| Language and lint | Strict TypeScript 6.0.3 candidate. TypeScript 7.1 was present in registry metadata, while typescript-eslint documents support below 6.1. Start with a stable ESLint 10 patch accepted by the Next config and verify the flat config locally. [TypeScript 6.0.3](https://github.com/microsoft/TypeScript/releases/tag/v6.0.3) · [typescript-eslint support](https://typescript-eslint.io/users/dependency-versions/) · [Next ESLint](https://nextjs.org/docs/app/api-reference/config/eslint) |
| UI | Tailwind CSS 4.3.5 and matching PostCSS plugin, current stable shadcn CLI and generated Radix components, stable Lucide React 1.x and Recharts 3.x. Match `react-is` to React and check the generated shadcn dependencies against the installed versions. [Tailwind metadata](https://registry.npmjs.org/tailwindcss/latest) · [shadcn for Next.js](https://ui.shadcn.com/docs/installation/next) · [Lucide React releases](https://www.npmjs.com/package/lucide-react?activeTab=versions) · [Recharts installation](https://github.com/recharts/recharts#installation) |
| Database | PostgreSQL 18, newest patched minor available to the selected host. Pin stable Prisma 7 CLI, client, and PostgreSQL adapter to the same compatible patch with `pg` 8.x. Use `prisma.config.ts`, ESM, and an explicit generated-client path. Prisma's documented `latest` tag pointed to an 8.x release candidate at review. [PostgreSQL support](https://www.postgresql.org/support/versioning/) · [Prisma release status](https://www.prisma.io/docs/orm/release-status) · [Prisma 7 requirements](https://www.prisma.io/docs/orm/v7/reference/system-requirements) |
| Identity and validation | Stable Better Auth 1.x with the Prisma adapter for server sessions, plus Zod 4.x in strict mode. Verify auth schema generation and session behavior against the selected releases. [Better Auth Next integration](https://better-auth.com/docs/integrations/next) · [Zod setup](https://zod.dev/) |
| Documents | `pdfjs-dist` 6.5.438 for text runs and page numbers. `mammoth` 1.13.1 for DOCX raw-text extraction after bounded ZIP preflight. Use a stable ZIP reader such as `yauzl` for member checks. Smoke-test both parsers in the separate Node worker. [PDF.js npm metadata](https://registry.npmjs.org/pdfjs-dist/latest) · [Mammoth npm metadata](https://registry.npmjs.org/mammoth/latest) · [Mammoth docs](https://github.com/mwilliamson/mammoth.js) |
| Tests | Vitest 5.1.2 with Vite 8.4.x and Playwright 1.66.1. Node 24 satisfies their published engines. Use Vitest for domain and DB integration and Playwright for user journeys and async Server Components. [Vitest metadata](https://registry.npmjs.org/vitest/latest) · [Vite releases](https://www.npmjs.com/package/vite?activeTab=versions) · [Playwright metadata](https://registry.npmjs.org/%40playwright/test/latest) · [Next testing guidance](https://nextjs.org/docs/app/guides/testing/vitest) |
| AI transport | Server-side HTTPS via Node fetch. Implement separate Gemini and OpenAI-compatible adapters to keep provider options and failure semantics local. Model IDs are configuration and require a live synthetic smoke test. |

## Code boundaries

| Planned path | Responsibility |
| --- | --- |
| `src/app/` | App Router layouts, pages, auth handler, and versioned API handlers |
| `src/components/` | shadcn primitives and reusable accessible UI |
| `src/features/` | Campaign, review, pipeline, interview, and posting views and presentational logic |
| `src/contracts/` | Zod request, response, and provider output contracts and their TypeScript types |
| `src/server/` | Auth and authorization, data access, domain services, parsing, redaction, provider adapters, and safe export |
| `src/worker/` | Lease recovery, bounded job execution, document parsing, and provider orchestration |
| `prisma/` | Prisma schema, versioned SQL migrations, and deterministic synthetic seed |

Pages use authorized server-side reads and Client Components for interaction and charts. Browser mutations use the API contracts. Both app and worker call domain services that enforce the same scope and revision checks. Candidate pages, job polling, and exports use private, uncached responses.

## PostgreSQL schema design

Use UUID primary keys, UTC `timestamptz`, and explicit enums. Mutable entities have `updatedAt` and an integer row version where user edits can conflict. Organization-owned rows carry `workspaceId`. Campaign-owned rows carry `campaignId` as well. Use composite unique keys and foreign keys on these scope columns where multiple ownership paths meet. Use migrations for PostgreSQL constraints that Prisma cannot express directly. Auth library models retain their adapter-required keys.

| Model | Principal fields and relationships | Key constraints and indexes |
| --- | --- | --- |
| `User`, `Workspace`, `WorkspaceMember` | Auth identity and sessions, workspace name and blind mode, owner/reviewer membership | Unique membership `(userId, workspaceId)`. Index memberships by workspace. |
| `HiringCampaign` | Workspace, title, description, JD and posting-facts revision counters, status, structured posting facts, current approved set reference | Index `(workspaceId, status, updatedAt, id)`. Scope the approved-set FK to this campaign. |
| `RequirementSet` | Campaign, sequence, source JD revision, state, generation origin, approver and approval time | Unique `(campaignId, sequence)`. Approved rows and criteria are immutable. Prior sets remain available for review history. |
| `JobRequirement` | Requirement set, ordinal, label, observable criterion, essential/preferred priority, optional verified JD source span | Unique `(requirementSetId, ordinal)`. Index by set. |
| `RecruitmentStage` | Campaign, stable code, label and display order | Unique `(campaignId, code)` and `(campaignId, position)`. Seed fixed stages on campaign creation. |
| `Candidate` | Campaign, stage FK, neutral alias, optional recruiter-entered display name, version | Unique `(campaignId, alias)`. Index `(campaignId, createdAt, id)` and `(campaignId, stageId, createdAt, id)`. |
| `UploadBatch`, `UploadBatchItem` | Campaign, creator, item ordinal and outcome, optional accepted document reference, safe error code | Unique `(batchId, ordinal)`. Duplicate items reference only an ordinal when applicable. Remove deleted candidates' accepted item rows. |
| `ResumeDocument`, `ResumePayload` | Candidate, batch, file kind, byte count, digest, parser version and state. One private transient payload row with bytes and expiry. | One resume per candidate in the first release. Unique `(campaignId, digest)` for deduplication. Index payload expiry. |
| `ResumeSegment` | Resume document, sanitized canonical text, stable ordered location | Unique `(resumeDocumentId, ordinal)`. Store one-based PDF page or DOCX paragraph when known. |
| `QualificationRun` | Candidate, approved set, job, origin, model and prompt/schema versions, completion timestamp | Index `(candidateId, requirementSetId, completedAt, id)`. Publish a run and its evidence atomically. |
| `CandidateQualification` | Qualification run, job requirement, evidence status, short reason | Unique `(qualificationRunId, jobRequirementId)`. FK scope includes requirement set. |
| `RequirementEvidence` | Qualification, resume segment, start and end offsets, exact sanitized quote | Enforce same candidate document as the qualification run. Check `0 <= start < end`. Application validates exact text and bounds. |
| `InterviewGuide`, `InterviewQuestion` | Campaign, optional candidate and run, set, origin, guide version, ordered questions with requirement ID and evaluation cue | Index by campaign or candidate and creation time. Unique question ordinal per guide. Candidate deletion cascades candidate-linked guides. |
| `JobPosting` | Campaign, set, JD and posting-facts revisions, target platform, draft fields, missing facts, recommendation reasons, provenance, version, state | Index `(campaignId, updatedAt, id)`. Record readiness actor and time. Scope the set FK to the campaign. |
| `WorkItem` | Scoped operation and subject references, immutable input versions, state, attempt, lease token and expiry, public error code and result reference | Index `(state, availableAt, id)`. Partial unique index for an active job for the same operation, subject, revision and origin. Candidate deletion removes its jobs. |
| `ProviderSlot`, `RateWindow`, `IdempotencyRecord` | Global leased provider slots, shared workspace/actor counters, short-lived idempotency keys with scoped result references | Slot identity is unique. Atomic counter update per bucket. Idempotency uniqueness covers actor, workspace, route, and key. No response bodies stored. |
| `AuditEvent` | Workspace, campaign where relevant, optional scoped subject, actor, action, limited metadata and timestamp | Index `(workspaceId, createdAt, id)`. Stage events store stage IDs. Deletion purges candidate-linked rows and writes a minimal deletion event. |

Campaign creation includes default stages in one transaction. Requirement approval checks the current JD revision and campaign version, freezes the set, flips the campaign's current approved pointer, and appends an audit event atomically. Editing the description increments the JD revision and makes any earlier approval historical for current views. Approving revised criteria requires a new set. A completed run on superseded criteria remains labelled historical. Current views use the newest completed run for the active set and show pending refreshes separately.

## Ingestion and asynchronous processing

1. Authorize and throttle before reading the upload body. Validate bounded multipart input and file signatures. In public synthetic mode compare each file digest to the approved library. Persist accepted candidates, documents, transient bytes, and parse work in a transaction. Isolate safe per-file validation failures.
2. The worker claims work in short transactions using `FOR UPDATE SKIP LOCKED` and leases. Parse docs in a restricted child process with time and memory ceilings. Normalize, segment, and redact text in that process. Store only safe segments on success and remove original bytes in the same transaction. Return scan or limit errors with recovery guidance. [PostgreSQL row locking](https://www.postgresql.org/docs/18/sql-select.html#SQL-FOR-UPDATE-SHARE)
3. The recruiter starts a batch or per-candidate analysis against the active approved set. A batch run schedules the parsed, eligible documents and identifies items still processing or in error. The recruiter can schedule remaining files after they finish parsing. Keep upload and qualification run states separate. If the payload for a retry expired, restore matching bytes to the existing resume record instead of creating a duplicate candidate.
4. Lease a provider slot for each external call. Start with two shared slots and one worker with two processing lanes. Set the slot lease longer than the hard request deadline and release it on completion. Work leases are renewed during execution. A commit must match the current lease token and existing subject. Validate output and commit the result and terminal job state atomically.
5. Use two automatic attempts per work item for retryable errors, including timeout, temporary upstream failure, and one retryable schema or citation failure. Persist terminal status for invalid inputs, unsupported model capabilities, or permanent configuration errors. A recruiter can explicitly reattempt recoverable failures. A retried provider request may be billed again even when database writes are deduplicated.

## Model workflow and grounding

- Use a provider interface taking a task, structured context, JSON schema, and an abort signal. Return JSON candidates and provider metadata. Gemini uses structured JSON output. OpenAI-compatible servers use configured `json_schema` or `json_object` mode according to endpoint and model support. Parse and validate all responses with Zod. Handle refusals, truncation, and invalid outputs explicitly. [Gemini structured output](https://ai.google.dev/gemini-api/docs/structured-output) · [OpenAI structured output](https://developers.openai.com/api/docs/guides/structured-outputs) · [NVIDIA LLM API](https://docs.api.nvidia.com/nim/reference/llm-apis)
- JD analysis proposes observable requirements and optional excerpts from sanitized role text. The recruiter can edit criteria and must approve them before use.
- Qualification extraction takes only sanitized resume segments and returns bounded job-related claims with citations. The evaluation call receives validated claims and excerpts plus the approved requirements. It returns one status, explanation, and zero or more citations per requirement. The server verifies exact requirement coverage, valid IDs, applicable evidence rules, and bounded output.
- A citation names a server-issued segment ID and an exact quote matching a unique span within that segment. The server computes zero-based UTF-16 offsets in the canonical sanitized text and supplies the segment's file locator. It rejects empty, ambiguous, altered, or out-of-scope quotes. If a supported or partially supported result has no valid quote, the candidate run fails validation instead of persisting unsupported evidence. Evidence verifies the text source. A recruiter's follow-up verifies the underlying claim.
- Interview generation receives approved criteria and optional verified current candidate evidence. Posting generation receives approved criteria and sanitized role facts. Both return editable drafts. Stage writes are only available through the human-authorized mutation service, which the worker cannot invoke.
- Stamp generated records with `LIVE_AI` or `DEMO_FIXTURE`, model and schema/prompt version where applicable, and source revision. Manually created requirement sets have `MANUAL` origin. Fixture mode runs local, deterministic response generation through the same contracts and evidence validator. Use the canonical synthetic role and resume library for fixture rehearsal and return a labelled availability error for unsupported fixture combinations. A live failure remains visible until an explicit retry or fixture run is started.

## Release environment

Phase 1 public demo sessions use isolated, expiring synthetic workspaces and require fixture configuration. The synthetic document library, parsing allowlist, and scheduled cleanup are scheduled with the upload workflow. A future private rehearsal can exercise configured live adapters. Keep each toolchain and migration smoke check in the [implementation plan](IMPLEMENTATION_PLAN.md).

## Phase 7 and 8 deployment boundaries

Private rehearsal can enable custom synthetic ingestion. The upload requires explicit confirmation and persists `ResumeDocument.localSynthetic`. The document worker runs the existing parser. Qualification extraction, evidence matching and interview templates run on the application server. Local matches with excerpts stay open for verification. The candidate contact record is omitted and sanitized text follows the candidate lifecycle. Unregistered files never enter live resume-based provider calls.

The agent planner receives the recruiter instruction and scoped counts. Its tools validate ownership, approval revision and candidate scope. Calls advance one step per request and persist the result before the browser starts the next step. Browser requests are bounded and can resume from server state.

Vercel uses the existing Node routes and a 4 MiB application upload limit. Runtime Prisma uses `DATABASE_URL` and migrations can use `DIRECT_DATABASE_URL`. See the [hosted release instructions](../README.md#prepare-a-vercel-and-neon-release). [Vercel Functions limits](https://vercel.com/docs/functions/limitations) · [Neon Prisma guide](https://neon.com/docs/guides/prisma)
