# API contracts

## Phase 5B Command Center

| Route | Contract |
| --- | --- |
| `POST /api/v1/agent-runs` | Takes `campaignId`, `instruction` and up to five `candidateIds`. Returns a validated plan in `AWAITING_APPROVAL`. |
| `GET /api/v1/agent-runs/{runId}` | Returns scoped plan status, candidate aliases, tool timing, errors and artifact links. |
| `PATCH /api/v1/agent-runs/{runId}` | Takes `version` and an action of `approve`, `cancel`, `advance` or `retry`. Approval precedes execution. A versioned advance claims one unit, and retry is allowed once for a recoverable failed step. |

All routes require a session. Mutations check the request origin. Campaign revisions and candidate ownership are checked during execution. Repeated commands with an old version return the current state without starting another unit of work.

## Phase 5 interview and pipeline services

| Route | Server service | Input and result |
| --- | --- | --- |
| `GET /api/v1/candidates/{candidateId}/interview-kits` | `listInterviewKits` | Scoped candidate ID. Returns up to 20 kits with eligibility, current revision state and provenance. |
| `POST /api/v1/candidates/{candidateId}/interview-kits` | `generateInterviewKit` | Focus and integer duration from 25 to 120 minutes. Requires approved current requirements and a processed bundled synthetic resume. Returns a new grounded kit. |
| `GET /api/v1/interview-kits/{kitId}` | `getInterviewKit` | Scoped version ID. Returns original and edited content, citations and stale status. |
| `PATCH /api/v1/interview-kits/{kitId}` | `updateInterviewKit` | Last `updatedAt` and edited questions. Requirement and source references must come from the kit. |
| `PATCH /api/v1/candidates/{candidateId}/pipeline` | `updateCandidateStage` | Last `updatedAt`, optional target stage, notes, and nullable ISO interview time. Transitions are explicitly authorized and audited. |
| `POST /api/v1/candidates/{candidateId}/pipeline` | `recordInterviewFeedback` | Last `updatedAt`, current `setId`, completion, requirement observations, skills, verification notes, notes, and optional decision and rationale. Appends a record without changing the stage. |

`getCampaignPipeline(workspaceId, campaignId)` supplies the server-rendered board with aliases, stage, evidence counts, stage history, interview schedule and feedback. Read services require an authenticated workspace ID. Mutations use a session-derived `RecruiterScope` with workspace and actor IDs and the validated Zod input exported by the feature. The HTTP layer checks request origin and bounds bodies. Cross-workspace requests return `404`; stale versions and unavailable transitions return `409`. Future orchestration can call these services using verified session context and separate recruiter approval for stage changes.

## Phase 6 posting routes

| Route | Contract |
| --- | --- |
| `POST /api/v1/campaigns/{campaignId}/postings` | Takes tone, audience, experience, company context and optional detail fields. Requires the current approved snapshot. Returns `201` and a new draft with seven editable formats, recommendations, missing fields, and provider provenance. |
| `PATCH /api/v1/job-postings/{postingId}` | Takes `platform`, `content`, and the last `updatedAt`. Returns the saved variant and current draft metadata. An older approval or concurrent edit returns `409`. |

The studio reads the latest 20 drafts through the authenticated server view. Both routes scope the record by workspace and require the existing same-origin mutation check. A failed provider request creates no draft. The public fixture uses the same validator and renderer.

## Implemented Phase 4 evidence routes

| Route | Contract |
| --- | --- |
| `POST /api/v1/campaigns/{campaignId}/analyse-candidates` | Optional `candidateIds` with up to 50 UUIDs. Returns `{ candidateIds, concurrency }` for up to 50 eligible candidates in intake order. |
| `POST /api/v1/candidates/{candidateId}/evidence` | Start or retry an individual attempt for the current approved snapshot. A completed current attempt is idempotent. |
| `GET /api/v1/candidates/{candidateId}/evidence` | Returns requirement evidence, verified source references, run state and provenance, and recruiter review state. Historical output is labelled `STALE`. |
| `PATCH /api/v1/candidates/{candidateId}/evidence` | Requires `runId`. Actions are `review` with `notes, completed`, `criterion` with `evidenceId, reviewed, flagged`, and `shortlist` with `selected, notes`. |

Routes use the existing response envelope, workspace sessions, origin checks and no-store responses. Duplicate processing or stale approval returns `409`. Slots and rate limits return `429`. Undoing a shortlist restores Under Review and records a stage audit event.

## Phase 3 resume and candidate routes

| Method and route | Behavior |
| --- | --- |
| `POST /api/v1/campaigns/{campaignId}/resumes` | Upload individual raw bytes using the file MIME type or `application/octet-stream`, URL-encoded `X-Resume-Filename`, and UUID `X-Resume-Batch`. Returns the saved document and a duplicate marker. The response is 201 for new attempts and 200 for duplicates. |
| `GET /api/v1/campaigns/{campaignId}/resumes` | Latest 50 scoped documents and persisted processing status. |
| `GET /api/v1/resumes/{resumeId}` | Scoped resume metadata and retry eligibility. |
| `POST /api/v1/resumes/{resumeId}/process` | Processes qualifications from canonical text with an approved current campaign snapshot. Compact status response. |
| `POST /api/v1/resumes/{resumeId}/retry` | Retains the candidate ID. Send the exact same original file for a retryable parse failure. Qualification retries use saved canonical text and an empty body. |
| `DELETE /api/v1/resumes/{resumeId}` | Owner-only. Deletes the resume and removes its candidate if no other resumes remain. |
| `GET /api/v1/campaigns/{campaignId}/candidates` | Paginated candidates for an authorized campaign. Supports search, status and blind-view filters. |
| `GET /api/v1/candidates/{candidateId}` | Candidate profile, sanitized evidence and sources, and provenance. Pass `blind=0` to reveal authorized contact and filename fields for this view. |
| `DELETE /api/v1/candidates/{candidateId}` | Owner-only. Deletes the candidate and dependent resume, text, contact, and qualification records. |
| `GET /api/v1/resumes/samples/{sampleId}` | Session-protected downloadable synthetic fixture. |

Mutations check the session and trusted origin. A current approval is required for upload, processing, and retries. The public demo accepts only registered synthetic file hashes. A workspace cannot query another workspace’s candidates, resumes, or duplicate status. Responses use the application’s safe error envelope. Work with a lease is represented by the saved phase, and expired attempts become eligible for bounded retry. Host limits may reject a request before the app receives it.

## Implemented Phase 2 campaign routes

Session cookies protect these routes. Mutations also validate the request origin. Responses are private and uncached. `C` is `/api/v1/campaigns/{campaignId}`.

| Method and route | Implemented behavior |
| --- | --- |
| `GET C` | Existing campaign detail plus update timestamp, latest approved JD revision, and current resume readiness. |
| `PATCH C` | `{action:"edit", updatedAt, ...campaignFields}` updates campaign fields. `{action:"archive", updatedAt}` closes an open campaign. Conflicting timestamps return `409`. |
| `DELETE C` | Owner-only. Accepts `{title,updatedAt}` as confirmation and returns `204`. Cascade removes the campaign and related records. |
| `POST C/analyse-jd` | Accepts `{jdRevision}` for the current saved JD. Returns `201` with the completed run ID. Concurrent or stale requests return `409`, quota errors `429`, missing configuration `503`, and upstream timeout `504`. |
| `GET C/analysis` | Returns the latest scoped run or null. Carries current phase, provenance, verified result, error code, and stale status. Used by the campaign progress display. |

The original list and creation routes continue to work. Requirement add, edit, remove, individual review, import, and approval use the existing Next.js server-action pattern through `reviewRequirement`. The action validates each command and draft version, checks session and origin, and writes under the scoped campaign lock. There are no duplicate requirement REST mutations. Requests are capped at 96,000 bytes for campaign edits, 1,024 for deletion, and 512 for analyse requests.

Proposed JSON API under `/api/v1`. In the route tables, `C` expands to `/api/v1/campaigns/{campaignId}`. All IDs are opaque UUIDs. Timestamps are UTC ISO 8601. Zod validates body, path, query, and provider responses. Allowlist updates to declared fields and refuse unknown fields for JSON mutations.

## Phase 1 endpoints

| Method and route | Implemented behavior |
| --- | --- |
| `GET /api/health` | Returns application and database status, an ISO timestamp, and HTTP `200` or `503`. The public response is uncached and contains no infrastructure details. |
| `GET /api/v1/campaigns` | Returns up to 50 campaigns for the session's workspace. Anonymous requests receive `401`. |
| `GET /api/v1/campaigns/{campaignId}` | Returns role details for a campaign in the current workspace. Unknown and out-of-workspace IDs receive `404`. |
| `POST /api/v1/campaigns` | Requires a session and trusted origin. The strict JSON body contains `title`, `company`, `department`, `location`, `employmentType`, and `jobDescription`. Returns `201` with the campaign ID, or a safe error code. |

Phase 1 login, logout, synthetic bootstrap, and manual requirement approval use protected server actions. The endpoints and extended guarantees below, including the Better Auth route proposal, represent the Phase 0 API plan. The implemented authentication uses server-stored opaque sessions.

## HTTP conventions

- Successful responses use `{"data": ...}`, with `201` for immediate creation and `202` for accepted asynchronous work. `204` has an empty body. CSV, synthetic fixture binaries, and Better Auth's own routes have their own response formats.
- Cookie-based session and workspace membership are required, with a limited bootstrap exception for synthetic demo sessions. Resolve workspace and actor server-side. Apply role checks and check trusted Origin on browser mutations. Return `404` for inaccessible resource IDs and `403` for a role without a requested permission in its own workspace.
- Lists return `{items, nextCursor}`. The default page size is 25 and maximum is 100. Use an opaque cursor bound to scope, filters, and stable ordering. Candidate order defaults to `createdAt ASC, id ASC`. Comparison preserves the submitted ID order.
- On mutable detail reads return an `ETag` based on row version. Require `If-Match` for edits, stage moves, approval, marking a posting ready, and candidate deletion. Return `428` when the precondition is absent and `412` for a stale version. Approval also checks the campaign version and current JD revision in the transaction.
- Require `Idempotency-Key` on creation and async-generation POSTs except demo bootstrap. Scope replay to actor, workspace, verb, route, and key for 24 hours. Reuse with a different validated payload returns `409`. A replay reauthorizes and returns a reference or current permitted representation. Deleted resources cannot be replayed.
- Return private `Cache-Control: no-store` on candidate, job, workspace, and report responses. Respect workspace blind mode in all read models, including exports and job result references.
- Model-backed generation routes accept an optional `generationMode` of `LIVE_AI` or `DEMO_FIXTURE`. The default comes from server configuration. Public sessions accept fixture mode only. A private rehearsal can explicitly start a new fixture job after a live failure where fixture inputs are supported. Replays keep their original generation mode.

## Session, dashboard, and campaigns

| Method and route | Request | Response |
| --- | --- | --- |
| `GET/POST /api/auth/[...all]` | Auth library contract | Better Auth session endpoints. First release uses pre-provisioned owner and reviewer accounts. |
| `POST /api/v1/demo/session` | Empty body. Available on the synthetic demo deployment. | `201` with isolated, expiring workspace and session cookie. Return `200` for an existing valid demo session. |
| `GET /api/v1/workspace` | Current session | `200` with name, role, blind mode, mode/provider label, and version. |
| `PATCH /api/v1/workspace` | `{blindMode}`, owner and version required | `200` updated workspace. Public synthetic workspaces keep blind mode enabled. |
| `GET /api/v1/dashboard` | Current workspace | `200` with active campaigns, stage counts by campaign and processing counts. |
| `GET /api/v1/campaigns` | Optional `status`, `q`, `cursor`, `limit` | `200` campaign summaries. |
| `POST /api/v1/campaigns` | `{title, jobDescription, postingFacts?}` | `201` campaign with default stages. |
| `GET C` | Campaign ID | `200` with title, role context, JD revision, current requirement set ID if valid, status, facts and version. |
| `PATCH C` | Allowlisted subset of `{title, jobDescription, status, postingFacts}` with version | `200` updated campaign. A JD change requires a new approval. A posting facts or title change increments the posting-facts revision and makes prior posting drafts historical for readiness. Closed campaigns block new work. |

Maximum lengths are 160 characters for campaign title and 20,000 for the job description. Campaign status is `ACTIVE` or `CLOSED`. Posting facts include applicant location eligibility, work arrangement, employment type, compensation text, employer, and application URL. Values omitted by the recruiter remain unknown until deliberately supplied.

## Job requirements

| Method and route | Request | Response |
| --- | --- | --- |
| `POST C/jd-analysis` | `{expectedJdRevision}` | `202` with JD-analysis job. A successful job creates an editable requirement set. |
| `GET C/requirement-sets` | Optional list cursor and limit | `200` current and historical set summaries. |
| `POST C/requirement-sets` | `{expectedJdRevision, criteria}` | `201` manual draft. |
| `GET C/requirement-sets/{setId}` | Set ID | `200` with state, source JD revision, provenance, criteria, approval metadata and version. |
| `PATCH C/requirement-sets/{setId}` | `{criteria}`, set version required | `200` revised draft. An approved set is immutable. |
| `POST C/requirement-sets/{setId}/approve` | `{expectedCampaignVersion}`, set version and idempotency key required | `200` frozen approved set and updated campaign version. Return `409` if source JD or campaign changed. |

`criteria` is an ordered list of 1–12 objects with `{label, criterion, priority}`. Priority is `ESSENTIAL` or `PREFERRED`. JD analysis may include verified source spans in generated drafts. Require explicit review of the current draft. Generation produces a draft even when no approved set exists.

## Documents, jobs, and candidate review

| Method and route | Request | Response |
| --- | --- | --- |
| `GET /api/v1/demo/resumes` | Synthetic demo session | `200` with available fixture IDs, safe labels, format, and download paths. |
| `GET /api/v1/demo/resumes/{fixtureId}` | Fixture ID in curated library | `200` synthetic PDF or DOCX attachment. |
| `POST C/resume-batches` | `multipart/form-data` with repeated `files` fields, or JSON `{fixtureIds}` in demo mode | `202` with batch ID and ordered per-file outcomes. All-invalid request returns `422` with item codes and ordinal. |
| `GET C/resume-batches/{batchId}` | Batch ID | `200` item states and counts, plus safe errors for failed files. Duplicate responses include no other candidate ID. |
| `POST C/resume-documents/{documentId}/payload` | Multipart with one `file` field. Body must match the existing digest and pass the current upload checks. | `202` with new parse job for an expired payload. Restore and enqueue in one transaction. |
| `POST C/resume-batches/{batchId}/analysis` | `{requirementSetId}` | `202` with the scheduled job IDs and per-item dispositions. Schedule currently parsed and eligible items only. Repeat with a new key after pending items finish. |
| `POST C/candidates/{candidateId}/analysis` | `{requirementSetId}` matching the current approval | `202` with the candidate qualification job. |
| `GET /api/v1/jobs/{jobId}` | Scoped job ID | `200` with state, operation, safe error, retry eligibility, result reference, and provenance. |
| `POST /api/v1/jobs/{jobId}/retry` | Empty body for same inputs and current compatible revision | `202` with a new work item. Changed inputs require a new operation. Expired resume bytes require re-upload. |
| `GET C/candidates` | Optional `stageId`, `requirementId` with `evidenceStatus`, `cursor`, `limit` | `200` candidate summaries scoped to current results. |
| `GET C/candidates/{candidateId}` | Optional `requirementSetId` for historical results | `200` candidate, stage, attempt state, run, approved requirement rows and evidence. |
| `PATCH C/candidates/{candidateId}` | `{displayName}` up to 120 characters, or null to clear, with candidate version. Available to a recruiter in private rehearsal when blind mode is off. | `200` updated candidate projection. The name stays out of model inputs. |
| `GET C/comparison` | Repeated `candidateId` for two or three distinct candidates and optional `requirementSetId` | `200` aligned requirements and candidate columns for one revision. Missing runs appear as unavailable cells. |
| `DELETE C/candidates/{candidateId}` | Owner and candidate version required | `204` after scoped data deletion commits. |

Initial per request limits are five files, 5 MiB per file, and 25 MiB of file payload. Cap the whole multipart body at 26 MiB, including overhead. Ignore client paths and MIME claims after validation. The public demo accepts only server-known synthetic bytes. Process item outcomes by input ordinal. Model evaluation uses the current approved set when queued and keeps a reference to that immutable set.

Job states are `QUEUED`, `RUNNING`, `SUCCEEDED`, `FAILED`, and `CANCELLED`. Poll at roughly two seconds while work is active, then back off. In a candidate view show stale or superseded results explicitly. A displayed processing state is distinct from a qualification status. A newer attempt can run alongside the last applicable completed result in the UI.

Evidence status enums are `SUPPORTED`, `PARTIALLY_SUPPORTED`, `NOT_DOCUMENTED`, and `REQUIRES_VERIFICATION`. Candidate requirement rows include the approved `requirementId`, status, concise reason, and evidence array. The example shows a supported excerpt from page 1 of a PDF.

```json
{
  "evidenceId": "550e8400-e29b-41d4-a716-446655440000",
  "quote": "Added Vitest integration tests for duplicate dispatch requests.",
  "source": {
    "documentLabel": "Resume 1",
    "kind": "PDF",
    "page": 1,
    "paragraph": null
  }
}
```

Return neutral aliases, safe document labels, and sanitized evidence in blind mode. Model-backed artifacts carry `{origin, model?, generatedAt, schemaVersion, promptVersion?}`. Set snapshots also identify the source JD revision.

## Pipeline, interviews, postings, and exports

| Method and route | Request | Response |
| --- | --- | --- |
| `GET C/pipeline` | Campaign ID | `200` stage IDs, labels, order, and counts. Use the candidate list route for paginated stage details. |
| `PATCH C/candidates/{candidateId}/stage` | `{stageId}`, candidate version and recruiter session required | `200` candidate with updated stage and version. Commit audit and stage update together. Repeating the current stage is a no-op after revision check. |
| `GET C/interview-guides` | Optional `candidateId`, `cursor`, `limit` | `200` guide summaries. |
| `POST C/interview-guides` | `{requirementSetId, candidateId?, qualificationRunId?}` | `202` interview-generation job. Candidate ID and matching current run ID travel together. Omit both for a role guide. |
| `GET C/interview-guides/{guideId}` | Guide ID | `200` guide, ordered questions, provenance, and version. |
| `PATCH C/interview-guides/{guideId}` | `{questions}` and guide version | `200` revised guide, still tied to the original approved set. |
| `GET C/postings` | Optional platform filter, cursor and limit | `200` posting summaries. |
| `POST C/postings` | `{requirementSetId, expectedCampaignVersion, platform}` | `202` job that creates a draft with channel recommendation rationale and missing facts. |
| `GET C/postings/{postingId}` | Posting ID | `200` draft or ready posting, source revisions, provenance, version. |
| `PATCH C/postings/{postingId}` | `{title, body}` and posting version | `200` edited draft. An edit requires a new readiness confirmation. |
| `POST C/postings/{postingId}/ready` | `{confirmReviewed: true}`, posting version and idempotency key | `200` recruiter-confirmed posting when source is current and required posting facts are present. |
| `GET C/reports/review.csv` | Optional stage filter and `requirementSetId` | `200` private on-demand CSV. One row per candidate and requirement with run state, stage, status, excerpt locator, and origin. |

Questions are ordered entries with question text, requirement ID, and a short job-related evaluation cue. Posting platforms use `GENERAL_JOB_BOARD`, `LINKEDIN`, or `COMPANY_CAREERS`. Readiness requires a current JD, approved set, and posting-facts revision, a title and body, employer and application URL, and the recruiter-supplied facts required by the chosen posting checklist. Record the recruiter’s review. Publishing happens through the recruiter's own platform account.

## Error envelope

```json
{
  "error": {
    "code": "APPROVED_REQUIREMENTS_REQUIRED",
    "message": "Approve the current role requirements before starting analysis.",
    "requestId": "req_example"
  }
}
```

| Status | Example codes and handling |
| --- | --- |
| `400`, `422` | `INVALID_REQUEST`, `NO_VALID_FILES`, `UNSUPPORTED_FILE`. Return safe field names or item ordinals and actionable metadata. |
| `401`, `403`, `404` | `AUTH_REQUIRED`, `ROLE_REQUIRED`, `NOT_FOUND`. Avoid tenant or candidate disclosure. |
| `409` | `APPROVED_REQUIREMENTS_REQUIRED`, `REVISION_CHANGED`, `NO_READY_DOCUMENTS`, `IDEMPOTENCY_CONFLICT`, `POSTING_FACTS_REQUIRED`, `DEMO_FIXTURE_UNAVAILABLE`. Provide resolution guidance. |
| `412`, `428` | `VERSION_MISMATCH`, `VERSION_REQUIRED`. Refresh the working copy. |
| `413`, `415` | `UPLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE`. Reject an oversized envelope or unsupported request encoding. |
| `429`, `503` | `RATE_LIMITED`, `SERVICE_UNAVAILABLE`. Use `Retry-After` when the server can determine it. |
| `500` | `INTERNAL_ERROR`. Return only the safe message and request ID. |

Asynchronous failures appear in the scoped job or batch representation using codes such as `SCAN_REQUIRES_TEXT`, `MALFORMED_DOCUMENT`, `SOURCE_TOO_LONG`, `PAYLOAD_EXPIRED`, `PROVIDER_TIMEOUT`, and `AI_OUTPUT_INVALID`. Provider error details and parsed input stay out of responses. See [Security](SECURITY.md) for quotas and data handling.

## Private synthetic uploads

The binary campaign resume upload accepts `X-Resume-Synthetic: 1` to confirm a newly created file is fully fictional. The server requires private rehearsal and `ALLOW_CUSTOM_SYNTHETIC_RESUMES=true`. Public demo always requires a bundled checksum. Retries use the original checksum and retain the stored local-only classification. Local qualification, evidence and interview records use origin `local_synthetic`. The application cap on Vercel is 4 MiB per file.
