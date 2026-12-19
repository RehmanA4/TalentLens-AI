# TalentLens AI

TalentLens AI gives recruiters a place to define role requirements, review evidence from a batch of resumes, and prepare interviews and job postings. Recruiters approve the criteria and make every pipeline decision. Evidence cards show the relevant resume excerpts and their locations.

## Project status

Phase 1 implements the TalentLens AI workspace, sign-in and sign-out, a database-backed dashboard, campaign creation, and manual requirement approval. Candidates, Resume Upload, Recruitment Pipeline, Interview Preparation, and Job Posting Studio show planned workflows. All workspaces use synthetic data for the buildathon.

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

For credential-based sign-in, run the provisioning script in PowerShell. Use a unique synthetic address and a password of 12–128 characters. The script creates an owner and an empty workspace.

```powershell
$env:TALENTLENS_DEMO_EMAIL = Read-Host 'Synthetic email address'
$tlDemoSecurePassword = Read-Host 'New demo password' -AsSecureString
$env:TALENTLENS_DEMO_PASSWORD = [System.Net.NetworkCredential]::new('', $tlDemoSecurePassword).Password
try { npm.cmd run demo:create } finally {
    Remove-Item Env:TALENTLENS_DEMO_PASSWORD, Env:TALENTLENS_DEMO_EMAIL
}
```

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
