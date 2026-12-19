# TalentLens AI engineering instructions

These instructions apply throughout this project. Start with [the roadmap](docs/IMPLEMENTATION_PLAN.md) and [the progress log](docs/PROGRESS.md). Use the product, architecture, API, and security documents as the implementation contracts. Update affected contracts in the same change when a behavior changes.

## Build and verify by phase

- Work on the current authorized phase. Keep changes focused on end-to-end recruiter tasks and preserve the approved workflow as the application grows.
- Use original code and synthetic demo materials. Record third-party licenses, pin stable dependencies in the npm lockfile, and resolve peer dependencies without force flags.
- Use strict TypeScript and the Next.js App Router. Keep authorization, Prisma, parsing, and model adapters in server-only modules. Share Zod schemas and typed DTOs at API boundaries. Expose only fields needed by the UI.
- Keep route handlers thin. Share domain logic between server-rendered views, API handlers, and the worker. Use transactions for changes that must commit together, and design job retries and user submissions for idempotency.
- Run relevant Vitest and Playwright checks, `npm run typecheck`, and `npm run lint` after each implementation phase. Run migration validation when the schema changes and a production build before signing off on the demo. Fix failures or record the precise blocker.
- Update `docs/PROGRESS.md` with files changed, exact commands, actual outcomes, and open blockers. Mark fixtures, mock-based tests, and live provider checks distinctly. If a check cannot run, record it as unrun with the reason.

## Recruiting and data rules

- Evaluate documented job-related qualifications against an immutable, recruiter-approved criteria revision. Use the four defined evidence statuses and validate quote locations against the source document representation.
- Recruiter-initiated stage mutations are the only way to record advancement or disposition. Keep candidate-level scores, automatic rankings, protected-attribute analysis, and personality predictions out of the product.
- Keep identity out of model inputs. Enforce blind mode in API and server views, comparison, exports, and cache behavior. Treat all uploaded and pasted content and all provider output as untrusted.
- Scope every candidate, artifact, and job read and write through authenticated workspace membership. Keep keys and resume contents out of client bundles, Git, logs, and error responses.
- Use synthetic data for public demos and automated tests. Preserve result provenance across UI, exports, and job history. Treat publishing recommendations as drafts for recruiter review and manual posting.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
