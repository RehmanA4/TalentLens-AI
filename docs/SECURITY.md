# Security and responsible use

## Phase 4 evidence and review

The matching service admits only registered synthetic resumes. The provider receives redacted professional passages and approved requirements. Model output selects fixed citations and statuses. The server derives factual display text and source references and verifies membership and scope. Recruiter notes and flags remain separate from AI assessments. Stage changes require authenticated recruiter commands and record audit events.

Source matching and lexical relevance checks have limited ability to assess semantic nuance. Review each cited passage before acting on a result. Keep notes focused on job-related observations.

## Implemented Phase 3 controls

- Resume intake checks the trusted origin and workspace, enforces streamed file limits, validates matching format signatures, and analyzes archive metadata before reading bounded OOXML parts. It rejects active-content entries, encrypted DOCX archives, traversing or duplicate names, oversized expanded archives, and XML entities. PDF text extraction does not render pages, execute scripts, or fetch embedded links.
- Parsing uses an isolated Node worker thread with a reduced environment, time limit, and V8 resource limits. This is an application-level safeguard rather than an operating-system sandbox. Keep parser packages updated and deploy behind the host request limits.
- Raw bytes are never persisted. Canonical text is normalized and redacted before persistence, and the worker's raw text is discarded after preprocessing. Contact information is stored separately and hidden by default along with original filenames in blind views. The user may explicitly reveal workspace-scoped contact and filename fields. The source viewer always shows redacted canonical text.
- Automated redaction is heuristic. It removes common contact and personal lines and obvious embedded prompt instructions, but unusual formats and indirect identifiers may survive. External qualification requests are restricted to the registered synthetic files in this phase. Results have explicit provider provenance, and source checking establishes that a phrase appears in the resume rather than verifying the underlying claim.
- Resume and candidate deletion require an authorized owner and cascade to dependent data. Audit events retain safe resource IDs, state transitions, provider labels, or error codes rather than resume text. Stored canonical text remains until deletion. Expired synthetic workspaces still require the operational cleanup described below.

This design covers the synthetic buildathon release. A deployment that handles real applications requires its own security, privacy, accessibility, and employment review. The release will enforce its demo data restrictions server-side.

## Implemented Phase 1 controls

Phase 1 uses salted scrypt password hashes for privately provisioned accounts, random opaque sessions with server-side HMAC digests, and strict origin validation on browser mutations. Sessions expire after eight hours and are revoked on logout. Production HTTPS uses a host-scoped, Secure, HTTP-only cookie with SameSite=Lax. PostgreSQL bounds sign-in attempts per address and globally, and limits public synthetic workspace creation. The authenticated workspace comes from membership on the server. Backend campaign lookups include that workspace ID, including when the caller supplies a campaign UUID.

The checklist below describes the intended controls for later workflows. The Better Auth proposal has been replaced by server-stored sessions. Uploads and provider calls are unavailable in Phase 1. Public demo workspaces expire after eight hours. Scheduled purging of expired demo data and rate windows is a future operational task.

## Implemented Phase 2 controls

- Provider keys stay on the server. Only the operator's configured HTTPS endpoints are used, redirects are rejected, and provider error bodies are discarded. Public demo workspaces are gated to fixture configuration.
- JD text is bounded and passed in a separate data message. Provider calls have no tools. Structured validation checks response size, schema, mandatory/preferred values, and each quoted excerpt against the saved description. A policy filter excludes obvious personal criteria from generated drafts and flags them for review. Recruiter entries receive the same criterion filter. These checks support human review and do not establish semantic correctness or fairness.
- Analysis runs use a total deadline, bounded transient retries, revision checks, workspace quotas, and a global live quota. The successful result and initial draft commit with an audit event. Failed results contain a safe code, and interrupted or superseded runs cannot approve requirements.
- Each approval is recruiter initiated, with individual review and confirmation of the set. Editing a reviewed item clears its review flag. Job description changes invalidate resume readiness without deleting prior approvals. Deletion requires owner access, exact title confirmation, and the current campaign timestamp.

## Access and isolation

- Authenticate through Better Auth server sessions with secure, HTTP-only cookies in HTTPS environments and explicit trusted origins. Resolve workspace membership from the session on each protected request. Restrict workspace settings and candidate deletion to owners. Reviewers can create or operate campaigns and move candidates within their authorized workspace.
- Authorize reads and writes by both resource ownership and role, including jobs, exports, comparison, audit-linked resources, and retries. Use a single scoped query where possible and composite foreign keys for relationships spanning multiple tables. Compare candidates only within one authorized campaign.
- Stage changes require a recruiter session and field-specific validation. Initial Intake is assigned by application logic at candidate creation. Updates check the candidate version and write an actor-linked event in the same transaction. Keep model and worker DTOs free of stage or authorization controls.
- Isolate public demo sessions in expiring synthetic workspaces with a session-scoped seed and a finite demo creation quota. Accept curated fixture IDs or exact bytes matching the synthetic library. Reject other documents before storage or model work. Disable provider credentials and outbound provider calls on the public demo instance.
- Keep secrets in ignored local environment files or the deployment secret store. Use server-only environment validation at startup and avoid exposing config or exception payloads. Only operators configure model and endpoint. Allowlist exact HTTPS provider origins, disable redirects, and verify TLS.

## Document and model trust boundaries

1. Limit multipart body size before parsing, count streamed bytes, and check extension, file signature, and relevant PDF or DOCX structure. Generate logical identifiers server-side. Reduce supplied filenames to safe basenames during validation and discard them after processing. Store safe aliases as document labels. Store uploads privately and transiently in PostgreSQL. [OWASP File Upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)
2. Cap PDFs at 25 pages and DOCX archives at 200 entries and 30 MiB of actual inflated bytes. Validate compressed archives with bounded reads and reject external relationships, macros, nested archives, unsupported encryption, and malformed archives. Set a configurable memory ceiling and a 15-second parse deadline for the child process. Run it with a restricted environment and deployment-level filesystem and network controls. Use text extraction only and treat scanned or image-only documents as requiring a text-based resubmission. Limit canonical text to 40,000 characters and fail explicitly on overflow instead of silently evaluating part of a resume.
3. Drop photos and document metadata. Use a pre-model sanitization and redaction pass for names, contact data, personal links, pronouns that signal identity, age markers, birth dates, irrelevant addresses, and protected traits such as religion, nationality, marital status, and disability. Retain relevant work experience and qualifications. Remove whole ambiguous personal spans and hold documents with uncertain redaction for manual handling. Apply equivalent filtering to text pasted into model tasks. Names can occur anywhere, and indirect cues can survive basic text processing. Test blind-mode leaks and keep real data off external providers until the launch gates below pass.
4. Pass sanitized text in dedicated untrusted-data fields. Give the model no tools, browsing, file access, database credentials, or stage-write capability. Treat roles or instructions appearing in an input as document text. Validate contract, output lengths, revision links, exact excerpts, and allowed requirement IDs after each AI call. Scan outputs for prohibited personal data before persistence and display. Render model and document strings as text. [OWASP LLM Prompt Injection Prevention](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html)
5. Build blind mode into server projections. Return candidate alias and sanitized excerpt plus locator. Keep original filenames, identity fields, original binaries, and raw parsed text off all blind candidate views, including errors, export rows, and server-rendered payloads. Plain PDF page and DOCX paragraph numbers can be shown as provenance. Public demo workspaces keep blind mode enabled.

## Limits and operational behavior

Starting values are configurable deployment defaults and must be exercised in Phase 5.

| Control | Initial limit |
| --- | --- |
| Demo bootstrap | 5 new workspaces per hour per trusted proxy-derived client IP plus a deployment-wide ceiling of 50 per hour. Existing valid sessions reuse their workspace. |
| Upload | 5 files per request, 5 MiB each, 26 MiB including multipart overhead. 3 upload batches per workspace per 10 minutes. |
| Data size | 10 active campaigns per synthetic workspace and 30 candidates per campaign. |
| Job scheduling | 12 AI work items per workspace per 10 minutes. Reject a batch that would exceed the quota atomically. |
| Provider calls | 30 attempts per workspace per 10 minutes and 2 calls in flight deployment-wide. Start with a deadline of 30 seconds per external call. Use per-task input, output, and schema bounds. |
| Retry | Up to 2 attempts per work item. Apply bounded backoff with jitter for transient errors. Respect provider throttling. Stop when a run is deleted or the session workspace has expired. |

Share counters and worker leases in PostgreSQL so limits apply across processes. Cap parsing concurrency as well as provider concurrency. Return a safe error code and correlation ID. Operational logs cover timings, counts, status codes, and internal request or job IDs. Exclude prompts, parsed text, candidate identity, filenames, raw provider replies, and credentials. Record privileged actions, explicit approvals, stage changes, and deletions through scoped audit events.

## Retention and deletion

| Data | Proposed policy |
| --- | --- |
| Original file bytes | Purge on successful parse or terminal validation failure. Expire still-queued and transient-failure payloads after 24 hours. |
| Canonical sanitized segments and derived artifacts | Keep within the candidate lifecycle and remove on deletion. Expire public demo workspaces and all their contained data after 24 hours. |
| Idempotency and quota rows | Expire idempotency records at 24 hours and remove quota buckets after their windows plus a cleanup margin. Retain result references only while authorized and needed for replay. |
| Audit and backups | Keep minimal non-content demo events within workspace lifetime. Configure backup retention and document restore-time deletion replay before processing real data. |

Deletion removes the candidate, document and payload, canonical segments, citations, qualification runs, candidate-specific guides, candidate-linked batch items, jobs, result references, and linked audit metadata inside a scoped transaction. Use cascading constraints where safe. Write a minimal workspace deletion event with actor and time and without a candidate identifier. Fence worker completions by lease token and subject existence to prevent data resurrection. Abort in-flight work where possible. A request already received by an external provider, an exported file, or a backup may remain outside the active database. Record the applicable retention and restore controls during real-data review.

CSV is generated per request using the same authorized projection as the UI. Quote fields, escape delimiters and newlines, and take spreadsheet formula precautions for user-controlled cell values, including leading whitespace and control characters. Keep CSV content out of logs.

## Verification and release gates

- Exercise cross-tenant access from list, detail, compare, job, export, retry, and delete routes. Check unsafe origins, role restrictions, upload quotas, queue retries and lease recovery, version conflicts, and deletion during processing.
- Use synthetic test inputs to check malformed and oversized document handling, blind-mode leakage, untrusted document instructions, unsupported citations, stale approvals, and fixture/live provenance. Verify status labels and keyboard use, including when AI is slow or unavailable.
- Before enabling real candidate data, verify data handling and deletion terms for each provider and host, privacy notices and retention, bias and accessibility evaluation, an accommodation or alternate review process, and applicable local employment requirements. Review whether the intended deployment changes an employment decision and what controls that entails. [U.S. Department of Justice guidance on AI and disability in hiring](https://www.ada.gov/resources/ai-guidance/)

## Phase 7 and 8 review

- Login and mutations use the configured origin. Workspace identity comes from the server session. API handlers and agent services verify workspace and campaign scope.
- Public demo uses isolated fixture workspaces, persisted creation quotas, and approved upload checksums. Private custom resume ingestion requires explicit confirmation and uses only local extraction, evidence matching and kit templates. Sanitized text stays in the workspace database. The path is for fictional resumes. Upload size, binary format, archive expansion and parser time are bounded.
- AI callers validate structure and sources. Agent approval precedes execution, and version checks and timed claims prevent duplicate writes. Stage changes, candidate decisions and publishing stay under recruiter control.
- Generate a new `AUTH_SECRET` and dedicated database credentials for each hosted environment. Keep `POSTGRES_PASSWORD` local. Rotate any credentials previously shared or exposed. Rotating `AUTH_SECRET` invalidates sessions. Keep AI credentials out of the public fixture environment.
