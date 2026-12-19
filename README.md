# TalentLens AI

TalentLens AI is an evidence-driven recruiter workspace. Screening a large resume batch takes time, and recruiting teams need to explain which qualifications are documented and which still need verification. TalentLens turns an approved job description and a batch of resumes into cited evidence recruiters can inspect, compare and discuss.

## What you can do

- Analyse a job description and approve or revise its requirements.
- Process synthetic PDF and DOCX batches, inspect page or paragraph citations, and compare candidates against the same criteria.
- Prepare sourced interview kits and manage notes, shortlists and stage changes.
- Generate and edit a job advertisement, export a platform-specific draft, and review curated publishing recommendations.
- Give the Agent Command Center a natural-language instruction, inspect its plan, approve the tools and scope, and open the resulting artifacts.

The agent follows **Plan → Approve → Execute → Observe → Review**. A Zod schema validates its structured plan. An allowlist limits it to scoped recruitment services, and PostgreSQL records execution status and artifacts. Recruiters make all shortlist, stage, hiring and publishing decisions.

**Stack:** Next.js App Router, React, TypeScript, Tailwind CSS, shadcn/ui, PostgreSQL, Prisma, Zod, Google Gemini and OpenAI-compatible provider adapters, Vitest, and Playwright.

[Open the public synthetic demo](https://talentlens-ai-mocha.vercel.app/login) · [GitHub repository](https://github.com/RehmanA4/TalentLens-AI) · [Buildathon demo script](docs/SUBMISSION.md)

## Screenshots

![Agent Command Center with a completed synthetic run](docs/media/agent-command-center.png)

[Candidate evidence](docs/media/candidate-evidence.png) · [Job Posting Studio](docs/media/job-posting-studio.png)

## Project status

Choose **Open a synthetic demo workspace** at the hosted login. The demo uses isolated fixture workspaces and bundled synthetic resumes. A private local rehearsal verified a complete multi-tool workflow with Gemini 3.5 Flash. Other configured models are subject to provider availability. [Verification results](docs/PROGRESS.md)

## Planning documents

| Document | What it covers |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Project-wide engineering and verification instructions |
| [Product requirements](docs/PRODUCT_REQUIREMENTS.md) | Recruiter workflow, all 12 screens, acceptance criteria, and synthetic demo brief |
| [Architecture](docs/ARCHITECTURE.md) | Dependency baseline, application boundaries, AI pipeline, and PostgreSQL schema design |
| [API contracts](docs/API_CONTRACTS.md) | Routes, request and response shapes, concurrency rules, and errors |
| [Implementation plan](docs/IMPLEMENTATION_PLAN.md) | Time-boxed phases, dependencies, risks, and demo release gates |
| [Security](docs/SECURITY.md) | Access controls, document handling, model boundaries, retention, and demo isolation |
| [Progress](docs/PROGRESS.md) | Decisions, verification results, and blockers |

## Run locally on Windows PowerShell

Run from this directory with Node.js 24 LTS, npm 11, and the local PostgreSQL 16 image or an authorized development database. The local .env, if already provisioned, contains working credentials. For a fresh checkout, generate them once before bringing up the database.

```powershell
if (-not (Test-Path .env)) {
    $tlDbPassword = node -p "require('node:crypto').randomBytes(24).toString('hex')"
    $tlAuthSecret = node -p "require('node:crypto').randomBytes(32).toString('hex')"
    (Get-Content .env.example -Raw).Replace('replace_me', $tlDbPassword).Replace('AUTH_SECRET=', "AUTH_SECRET=$tlAuthSecret") |
        Set-Content .env -Encoding ascii -NoNewline
}
npm.cmd ci --strict-peer-deps
docker compose up -d --pull never --wait
npm.cmd run db:generate
npm.cmd run db:migrate
npm.cmd run local -- demo 3000
```

Open [TalentLens AI](http://127.0.0.1:3000) or check [application health](http://127.0.0.1:3000/api/health). The local launcher sets the exact browser origin for its process, checks that the selected port is free, and leaves `.env` intact. Use the printed `127.0.0.1` URL. For another port, run `npm.cmd run local -- demo 3110`. After a production build, append `start` to run the built app. Compose uses the dedicated `talentlens-postgres` service on port `127.0.0.1:5433`. For hosted PostgreSQL, set `DATABASE_URL` and omit Compose.

### Access a demonstration workspace

Start with `npm.cmd run local -- demo 3000` and choose **Open a synthetic demo workspace**. The launcher selects fixture mode and blanks provider keys for that process. Each new browser session can start an isolated empty workspace without credentials.

Create a campaign and select **Use synthetic sample description**. In the campaign, select **Analyse synthetic sample**. The labelled result includes source excerpts, role context, and clarification questions. Edit, add, or remove requirements, mark each remaining item reviewed, then confirm **Approve reviewed requirements**. A subsequent job description edit preserves the prior approved set and requires a current approval before the campaign is ready for resumes.

Open **Resume Upload** from the approved campaign and select **Load sample resumes** followed by **Upload and process**. The eight original synthetic documents exercise actual PDF and DOCX parsing and labelled fixture qualification extraction. Open a candidate profile to inspect resume excerpts, follow source references, or reveal synthetic contact details. Live resume-based features accept only exact matches from the supplied library. For your own fully fictional files, set `ALLOW_CUSTOM_SYNTHETIC_RESUMES=true` in private rehearsal, restart, and check the confirmation in Resume Upload. TalentLens extracts excerpts under common headings such as Skills, Experience, Projects, Education, and Certifications, surfaces potential evidence for verification, and prepares a rule-based interview kit. These results are labelled **Local synthetic**. Resume text stays within the application and workspace database. Use fully synthetic data.

### Resume limits and hosting

The local defaults are 20 files per batch, 10 MiB per file, 100 MiB per batch, two processing slots, and 36,000 extracted characters per resume. Uploads are streamed as individual binary requests, followed by separate extraction requests. Reduce `RESUME_MAX_FILE_MIB` to fit the deployed host or reverse proxy. Set `RESUME_MAX_FILES`, `RESUME_MAX_BATCH_MIB`, `RESUME_MAX_CONCURRENT`, and `RESUME_MAX_TEXT_CHARS` in [.env.example](.env.example) as needed. Production hosting must support Node worker threads and ship the traced parser dependencies and synthetic files. Scanned PDFs require OCR outside TalentLens, and encrypted PDFs must be unlocked before upload.

### Provision a private recruiter account

Run this once in PowerShell with a unique synthetic email and a strong password of 12–128 characters. The script creates an owner and an empty workspace. The password prompt is masked. The command clears both provisioning variables afterward.

```powershell
$env:TALENTLENS_DEMO_EMAIL = Read-Host 'Synthetic email address'
$tlDemoSecurePassword = Read-Host 'New demo password' -AsSecureString
$env:TALENTLENS_DEMO_PASSWORD = [System.Net.NetworkCredential]::new('', $tlDemoSecurePassword).Password
try { npm.cmd run demo:create } finally {
    Remove-Item Env:TALENTLENS_DEMO_PASSWORD, Env:TALENTLENS_DEMO_EMAIL
}
```

### Run a private live AI rehearsal

Keep provider settings in the gitignored local environment. Start with `npm.cmd run local -- rehearsal 3112`, open the printed URL, and sign in with the account you provisioned. Use a synthetic job description. Set `AI_MODEL` to a model ID your provider account can access.

| Provider | Configuration |
| --- | --- |
| Gemini | `AI_PROVIDER=gemini`, `GEMINI_API_KEY`, and `AI_MODEL`. The model needs REST structured JSON output. |
| OpenAI-compatible | `AI_PROVIDER=openai_compatible`, `OPENAI_COMPATIBLE_API_KEY`, `OPENAI_COMPATIBLE_BASE_URL` ending in the provider's API version segment, and `AI_MODEL`. Use `https://integrate.api.nvidia.com/v1` for NVIDIA's hosted API. |

`OPENAI_COMPATIBLE_RESPONSE_FORMAT` selects `json_schema` or `json_object`. Set `OPENAI_COMPATIBLE_TOKEN_FIELD=max_completion_tokens` only when the configured model requires it. The defaults are a 60-second total request budget, up to two transient retries, and 4,096 output tokens. Configure them using `AI_REQUEST_TIMEOUT_MS`, `AI_MAX_RETRIES`, and `AI_MAX_OUTPUT_TOKENS`. A live failure has its own status and error. Fixture output is available only in fixture mode and requires the supplied synthetic description.

### Create a job posting

Approve the current campaign requirements, select the campaign in **Job Posting Studio**, and enter any verified compensation, benefits, and application instructions. Generate the advertisement, choose a platform variant, then edit, save, copy, or export it. Regeneration creates a new draft. A changed description or requirement approval makes prior drafts stale. The history shows the 20 latest drafts, and all saved versions remain in PostgreSQL. Recommendations guide manual publishing. Missing information is shown alongside the draft.

### Prepare interviews and record feedback

From a candidate profile or the pipeline, open **Interview Preparation**. Select the candidate, focus and duration. Generate a kit, open citations, edit or add questions, and save, copy, or export it. Generating again creates a separate kit. A changed approved requirement, extraction or evidence revision makes earlier kits stale.

In **Recruitment Pipeline**, select a campaign and use the candidate’s stage controls to move them explicitly. The interview time uses UTC. After moving a candidate to Interview planned, record observations, completion, and any decision and rationale. Saving feedback leaves the stage unchanged. Move the candidate explicitly after completing the relevant feedback.

### Checks and production

```powershell
npm.cmd run db:validate
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run test:integration
npx.cmd playwright install chromium
npm.cmd run build
npm.cmd run test:e2e
```

Integration and browser checks use the configured development database, create scoped synthetic accounts, and clean up those accounts and workspaces. Playwright runs the application on port 3100. Screenshots are written under `screenshots/` and `test-results/`.

On a Linux host, use `npm` in place of `npm.cmd`. Set the same server settings from [.env.example](.env.example) in the host secret store, use an HTTPS `APP_ORIGIN`, and set a TLS-enabled hosted `DATABASE_URL`. Generate Prisma Client, apply the migration using the deployment job, build the app, and start it with `npm start`. Docker Desktop is needed only if you choose it for local PostgreSQL. See the [progress log](docs/PROGRESS.md) for exact installed versions and verification results.

## Demo flow

Create a campaign → approve job requirements → upload synthetic PDF and DOCX resumes → run qualification analysis → inspect excerpts → compare candidates → manually shortlist → generate interview questions → generate a platform-specific posting.

The public workflow uses the bundled samples and labels fixture results. The Agent Command Center requires recruiter approval before running tools and links to saved artifacts. Private live rehearsals display the planner provider and model.

## Prepare a Vercel and Neon release

1. Use a dedicated Neon database branch per Vercel environment. Select Node.js 24.x and enable Fluid compute. Keep the database and app regions close. Configure preview and production origins separately. [Vercel Function duration](https://vercel.com/docs/functions/configuring-functions/duration)
2. Set `DATABASE_URL` to the TLS-enabled pooled Neon URL, `AUTH_SECRET` to a new secret of at least 32 characters, and `APP_ORIGIN` to the exact HTTPS origin without a trailing slash. For public submission, set `APP_DATA_MODE=synthetic_demo` and `AI_PROVIDER=fixture`, leave both AI keys unset, and keep `ALLOW_CUSTOM_SYNTHETIC_RESUMES=false`. For a private rehearsal, use `APP_DATA_MODE=synthetic_rehearsal` and the chosen provider settings above. [Neon Prisma guide](https://neon.com/docs/guides/prisma)
3. In a release shell for that database, set `DIRECT_DATABASE_URL` to the Neon direct TLS URL. Run `npm ci`, `npm run db:validate`, `npm run db:migrate`, and `npx prisma migrate status`. Prisma CLI uses the direct URL when set and otherwise uses `DATABASE_URL`. The application uses `DATABASE_URL` only. `npm run build` generates the client and leaves migrations to the release job.
4. After an authorized deployment, check `GET /api/health` for HTTP 200 and database connectivity. Open an anonymous demo in a fresh browser, upload bundled resumes, and approve and execute a multi-step agent plan. The Vercel app cap is 4 MiB per file within the default 4.5 MB platform body limit. Parsing and qualification calls run separately. Agent execution advances one persisted step per request with a 130-second tool deadline and a 150-second route limit. [Vercel Functions limits](https://vercel.com/docs/functions/limitations)

All nine migrations were applied to the dedicated Neon database in AWS Singapore. See the [progress log](docs/PROGRESS.md) for hosted verification status.


The public release is available at [talentlens-ai-mocha.vercel.app](https://talentlens-ai-mocha.vercel.app/login). The Vercel project is [TalentLens AI](https://vercel.com/rehman-312d/talentlens-ai). To enable automatic Git deployments, grant the [Vercel GitHub app](https://github.com/apps/vercel/installations/new) access to this repository, then open **Settings → Git** in the existing project and connect the `main` branch. The current public release was deployed from a clean archive.
