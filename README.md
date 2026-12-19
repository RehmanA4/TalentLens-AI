# TalentLens AI

TalentLens AI gives recruiters a place to define role requirements, review evidence from a batch of resumes, and prepare interviews and job postings. Recruiters approve the criteria and make every pipeline decision. Evidence cards show the relevant resume excerpts and their locations.

After approving requirements and processing resumes, open the campaign’s evidence workspace. Analyse eligible candidates, filter the matrix, compare two or three profiles, and open citations for review. Confirm or reverse shortlist decisions on the candidate profile. The dashboard and pipeline reflect those decisions.

`EVIDENCE_MAX_CONCURRENT` defaults to two and also accepts one. Each analysis uses an individual request that can run for the configured AI deadline plus database work. See [verification and limitations](docs/PROGRESS.md).

## Project status

Phase 3 adds PDF and DOCX batch ingestion, structured qualification extraction, and a blind candidate workspace. Recruiters approve a versioned requirement set before processing resumes. Pipeline stage changes, requirement matching, interview preparation, and job posting generation are later workflows. Use synthetic data for the buildathon.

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
npm.cmd run dev
```

Open [TalentLens AI](http://localhost:3000) or check [application health](http://localhost:3000/api/health). Compose uses the existing `postgres:16-alpine` image, the `talentlens-postgres` container, a dedicated `talentlens-ai_talentlens_pgdata` volume, and port `127.0.0.1:5433`. For a hosted database, set `DATABASE_URL` and omit the Compose command. The authentication origin must match the exact browser origin.

### Access a demonstration workspace

Set `APP_DATA_MODE=synthetic_demo`, use `AI_PROVIDER=fixture`, and leave both AI keys blank. Restart the app, then choose **Open a synthetic demo workspace** on the login page. Each new browser session can start an isolated empty workspace.

Create a campaign and select **Use synthetic sample description**. In the campaign, select **Analyse synthetic sample**. The labelled result includes source excerpts, role context, and clarification questions. Edit, add, or remove requirements, mark each remaining item reviewed, then confirm **Approve reviewed requirements**. A subsequent job description edit preserves the prior approved set and requires a current approval before the campaign is ready for resumes.

Open **Resume Upload** from the approved campaign and select **Load sample resumes** followed by **Upload and process**. The eight original synthetic documents exercise actual PDF and DOCX parsing and labelled fixture qualification extraction. Open a candidate profile to inspect resume excerpts, follow source references, or reveal synthetic contact details. The fixture extracts qualifications only for the supplied documents. Private rehearsal can parse other PDFs or DOCX documents for source inspection, but this release sends only the registered synthetic resumes for AI qualification extraction.

### Resume limits and hosting

The local defaults are 20 files per batch, 10 MiB per file, 100 MiB per batch, two processing slots, and 36,000 extracted characters per resume. Uploads are streamed as individual binary requests, followed by separate extraction requests. Reduce `RESUME_MAX_FILE_MIB` to fit the deployed host or reverse proxy. Set `RESUME_MAX_FILES`, `RESUME_MAX_BATCH_MIB`, `RESUME_MAX_CONCURRENT`, and `RESUME_MAX_TEXT_CHARS` in [.env.example](.env.example) as needed. Production hosting must support Node worker threads and ship the traced parser dependencies and synthetic files. Scanned PDFs require OCR outside TalentLens, and encrypted PDFs must be unlocked before upload.

For credential-based sign-in, run the provisioning script in PowerShell. Use a unique synthetic address and a password of 12–128 characters. The script creates an owner and an empty workspace.

```powershell
$env:TALENTLENS_DEMO_EMAIL = Read-Host 'Synthetic email address'
$tlDemoSecurePassword = Read-Host 'New demo password' -AsSecureString
$env:TALENTLENS_DEMO_PASSWORD = [System.Net.NetworkCredential]::new('', $tlDemoSecurePassword).Password
try { npm.cmd run demo:create } finally {
    Remove-Item Env:TALENTLENS_DEMO_PASSWORD, Env:TALENTLENS_DEMO_EMAIL
}
```

### Configure live JD analysis for a private rehearsal

Set `APP_DATA_MODE=synthetic_rehearsal` and restart Next.js after changing server configuration. Sign in with a provisioned account and use a synthetic job description. Set `AI_MODEL` to a model ID your provider account can access.

| Provider | Configuration |
| --- | --- |
| Gemini | `AI_PROVIDER=gemini`, `GEMINI_API_KEY`, and `AI_MODEL`. The model needs REST structured JSON output. |
| OpenAI-compatible | `AI_PROVIDER=openai_compatible`, `OPENAI_COMPATIBLE_API_KEY`, `OPENAI_COMPATIBLE_BASE_URL` ending in the provider's API version segment, and `AI_MODEL`. Use `https://integrate.api.nvidia.com/v1` for NVIDIA's hosted API. |

`OPENAI_COMPATIBLE_RESPONSE_FORMAT` selects `json_schema` or `json_object`. Set `OPENAI_COMPATIBLE_TOKEN_FIELD=max_completion_tokens` only when the configured model requires it. The defaults are a 60-second total request budget, up to two transient retries, and 4,096 output tokens. Configure them using `AI_REQUEST_TIMEOUT_MS`, `AI_MAX_RETRIES`, and `AI_MAX_OUTPUT_TOKENS`. A live failure has its own status and error. Fixture output is available only in fixture mode and requires the supplied synthetic description.

Live Gemini and OpenAI-compatible credentials were unavailable during Phase 3 verification. Phase 2 verified both adapters with mocked responses, and Phase 3 uses the same adapters for qualification extraction. Public demo sessions use local fixture playback after real file parsing.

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

Integration and browser checks use the configured development database, create scoped synthetic accounts, and clean up those accounts and workspaces. Playwright runs the application on port 3100 and writes screenshots under `screenshots/`.

On a Linux host, use `npm` in place of `npm.cmd`. Set the same server settings from [.env.example](.env.example) in the host secret store, use an HTTPS `APP_ORIGIN`, and set a TLS-enabled hosted `DATABASE_URL`. Generate Prisma Client, apply the migration using the deployment job, build the app, and start it with `npm start`. Docker Desktop is needed only if you choose it for local PostgreSQL. See the [progress log](docs/PROGRESS.md) for exact installed versions and verification results.

## Demo flow

Create a campaign → approve job requirements → upload synthetic PDF and DOCX resumes → run qualification analysis → inspect excerpts → compare candidates → manually shortlist → generate interview questions → generate a platform-specific posting.

This is the target demo across multiple phases. The planned product labels generated results as **Live AI** or **Demo fixture** and uses a curated synthetic document library for public uploads.
