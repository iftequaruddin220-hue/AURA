# AURA Analytics

AURA (Autonomous Unified Reporting & Analytics) is a B2B analytics workspace built around a deterministic browser/TypeScript calculation engine, PostgreSQL + Drizzle ORM multi-tenant persistence, Firebase Authentication, and optional OpenAI narrative synthesis. Profiling, quality audits, star-schema modeling, semantic metrics, root-cause decomposition, forecasting, anomaly detection, and chart aggregation run deterministically; the AI layer only receives pattern-masked summaries rather than raw dataset rows.

## Architecture Overview

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Browser SPA (React 19 + TypeScript + Vite + Tailwind + Recharts)        │
│  AppShell (9 focused destinations across Workspace/Analytics/Platform)  │
│  ├── Deterministic Engines (src/lib/*): Profiler, Cleaner, Metrics,     │
│  │   RCA, Forecasting, Scenarios, Anomalies, Dashboard Visual Engine    │
│  ├── Signed-out Mode: Browser-local IndexedDB (zero unauth server sync) │
│  └── Signed-in Mode: Firebase ID Token -> Server-Authoritative API      │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ Authorization: Bearer <Firebase ID Token>
┌───────────────────────────────▼─────────────────────────────────────────┐
│ Express API Server (server.ts + server/*)                               │
│  ├── Helmet Security Headers (CSP, HSTS, X-Frame-Options, Referrer)     │
│  ├── /api/live, /api/health, /api/ready (Cached Core Readiness Probe)   │
│  ├── /api/analyze, /api/ask, /api/dax-sql, /api/ai/dashboards/*         │
│  │   (Scoped Auth + Workspace RBAC + AI Rate Limit + DLP Redaction)     │
│  └── /api/v1/* (Workspaces, Row-Locked Chunked Datasets, Dashboards,    │
│      Saved Insights, Verified-Email Invitations, Sync Jobs, Baselines,  │
│      SSRF-Pinned Connector Probes, Admin-Only Server Audit Logs)        │
└───────────────┬──────────────────────────────────────┬──────────────────┘
                │                                      │
   ┌────────────▼────────────┐            ┌────────────▼────────────┐
   │ PostgreSQL (Drizzle ORM)│            │ OpenAI API (Optional)   │
   │ 15 tables + RLS + TLS   │            │ Narrative & Draft Code  │
   └─────────────────────────┘            └─────────────────────────┘
```

## Capability Matrix (Honest Maturity Status)

| Feature | Maturity Label | Notes |
|---|---|---|
| CSV / XLSX / TSV / JSON ingestion & profiling | **Implemented** | Client-side parser (`papaparse` + `read-excel-file` for `.xlsx`), international number normalization, and deterministic profiling (`src/lib/`). |
| Deterministic analytics (KPIs, RCA, Forecast, Anomalies, Scenarios, Dashboards) | **Implemented & Unit-Tested** | Covered by `test/edgeCases.test.ts`, `test/mathIntegrity.test.ts`, and `test/dashboardEngine.test.ts`. |
| Firebase Auth + Server Workspace RBAC + PostgreSQL RLS | **Implemented & DB-Tested** | Server verifies Firebase ID tokens via Admin SDK, scopes workspace requests via `X-Workspace-Id` / body, runs tenant queries inside `aura_tenant_rls` transactions (`SET LOCAL ROLE aura_tenant_rls` failing closed) with `FORCE ROW LEVEL SECURITY` across all 13 workspace-scoped tables (`0005_rls_hardening.sql`), verifies active `SQL_USER` RLS membership at startup (`verifyStartupDatabaseRls`) and via `/api/ready`, and enforces Admin-only reads for audit logs, invitations, and connectors. |
| PostgreSQL persistence & row-locked chunk uploads | **Implemented & DB-Tested** | 15 Drizzle tables (`users`, `workspaces`, `workspace_members`, `datasets`, `dataset_chunks`, `dashboards`, `dashboard_versions`, `jobs`, `invitations`, `historical_baselines`, `connectors`, `audit_logs`, `saved_insights`, `rate_limit_buckets`, `ai_usage_ledger`), parent-workspace -> dataset `SELECT ... FOR UPDATE` locking, cumulative byte/row/workspace-storage quotas (capped at 100 MB / 250k rows / 500 MB), `25 MB` response & `chunkLimit <= 16` paginated `/chunks` reads, and `SECURITY DEFINER` abandoned upload cleanup. |
| Transactional workspace invitations | **Implemented & DB-Tested** | Single-use SHA-256 hashed tokens requiring `email_verified === true`, scoped under `app.invite_token_hash` RLS context, redeemed atomically without lowering existing roles, and persisting `EXPIRED` state cleanly before returning `INVITATION_EXPIRED`. |
| Ask AURA / Executive Briefing / Dashboard AI Planner | **Optional (Implemented)** | Requires `OPENAI_API_KEY`; deterministic analytics and deterministic dashboard planner work without it. Server-side DLP masks emails (including domain), SSNs, Luhn-verified/grouped payment cards (strings and numeric JSON values), formatted phone numbers, and API secrets; enforced by pre-auth IP rate limiting, PostgreSQL-backed rate buckets, and atomic row-locked monthly AI request & pre-call worst-case token budget reservations (`estimateAiRequestReservedTokens`) with fail-closed reconciliation (`503 AI_USAGE_LEDGER_UNAVAILABLE` if ledger persistence fails). |
| DAX / SQL Studio generation | **Draft Only** | Outputs `DRAFT_UNVALIDATED` code with static dialect warnings; never executed automatically. |
| Saved analysis bookmarks (`Saved Insights`) | **Implemented (Hybrid)** | Authenticated users persist bookmarks to PostgreSQL (`saved_insights` table, workspace-isolated); signed-out users store bookmarks locally in IndexedDB. |
| Analytical jobs (`DATASET_AUDIT`, `BASELINE_SNAPSHOT`, `SCHEMA_VALIDATION`) | **Synchronous Operations** | Execute synchronously inside authenticated requests with conditional state transitions (`RUNNING -> COMPLETED/FAILED`); mid-run cancellation returns `409 Conflict`. |
| REST API & PostgreSQL connectors | **Probe-Only (Admin)** | Admin-only, rate-limited, DNS-pinned SSRF-guarded HTTPS/TCP reachability probes (`NETWORK_REACHABLE`) with trailing-dot and reserved TLD blocking; SQL authentication and automated data sync are not implemented. |
| MySQL / Google Sheets / Snowflake / BigQuery connectors | **Not Implemented** | Explicitly return `NOT_IMPLEMENTED`. |

## Package Manager & Reproducible Setup

This repository uses **Bun** with a committed `bun.lock` lockfile (Node.js 20.19+ / 22+ is supported for runtime scripts and Docker deployment).

```sh
bun install --frozen-lockfile
bun run dev
```

Open `http://localhost:3000`. Configure environment variables in `.env` (see `.env.example`):

- `SQL_HOST`, `SQL_PORT`, `SQL_SSL`, `SQL_SSL_CA`, `SQL_SSL_REJECT_UNAUTHORIZED`, `SQL_STATEMENT_TIMEOUT_MS`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`: PostgreSQL runtime connection settings. In `NODE_ENV=production`, TLS with verified certificates (`rejectUnauthorized=true`) is mandatory (even before DB vars are parsed, via `assertProductionDatabaseSecurity()`) with optional custom CA (`SQL_SSL_CA` across both runtime `pg` pools and `src/db/drizzle.config.ts`); disabling TLS or certificate verification causes startup failure.
- `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`: PostgreSQL admin credentials for Drizzle migrations. `bun run db:migrate` automatically runs `scripts/ensureRlsRoleGrant.ts` afterwards to grant `aura_tenant_rls` and required schema/table/function privileges to `SQL_USER` even when `SQL_USER` is a separate non-owner role, and `verifyStartupDatabaseRls()` validates that membership at server startup.
- `FIREBASE_PROJECT_ID` & `GOOGLE_APPLICATION_CREDENTIALS`: Server-side Firebase Admin configuration (Application Default Credentials are provided automatically on GCP / Cloud Run).
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`: Client-side Firebase Web SDK settings for Google Sign-In.
- `BOOTSTRAP_OWNER_EMAIL`: Optional one-time initial `Owner` promotion (requires `email_verified === true` and zero existing `Owner` rows in `users`, serialized via transaction advisory lock).
- `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_TIMEOUT_MS`, `MAX_AI_MONTHLY_REQUESTS_PER_WORKSPACE`, `MAX_AI_MONTHLY_TOKENS_PER_WORKSPACE`: Optional OpenAI configuration (40s default timeout, 1 automatic retry) and per-workspace monthly AI quota guards.
- `MAX_WORKSPACES_PER_USER`, `MAX_DATASETS_PER_WORKSPACE`, `MAX_DATASET_BYTE_SIZE`, `MAX_DATASET_ROW_COUNT`, `MAX_WORKSPACE_STORAGE_BYTES`, `MAX_IN_MEMORY_DATASET_BYTES`, `RATE_LIMIT_IP_PER_MINUTE`: Optional account, dataset upload/storage, and IP rate-limit quotas (clamped to server hard ceilings of 100 MB dataset, 250k rows, 500 MB workspace storage, 25 MB full-row/chunk-page response limits, and 120 IP req/min).

Keep all private keys, service-account JSON files, and database credentials out of version control and never expose secrets via `VITE_*`.

## Database Migrations

Committed Drizzle SQL migrations live in `drizzle/` (configured via `src/db/drizzle.config.ts`).

```sh
bun run db:generate   # Generate incremental SQL migrations from src/db/schema.ts
bun run db:migrate    # Apply committed migrations to PostgreSQL + verify/grant aura_tenant_rls to SQL_USER
```

## Verification, Secret Scanning, Docker & CI

```sh
bun run check:secrets # Scan tracked files for API keys, PEM keys, and credential files
bun run lint          # Strict TypeScript type checking (tsc --noEmit)
bun run test          # Secret scan + edgeCases + mathIntegrity + dashboardEngine + apiSecurity suites
bun run build         # Production frontend (Vite) and server (esbuild) bundle
bun run start         # Run compiled production server (enforces NODE_ENV=production)
```

A production multi-stage `Dockerfile` (non-root `aura` user, `NODE_ENV=production`, `/api/live` healthcheck) is included for Cloud Run and container deployments.

GitHub Actions CI (`.github/workflows/ci.yml`) runs with least-privilege `permissions: contents: read` for frozen-lockfile installation, dependency audit (`bun audit --audit-level=high`), secret scanning, migration presence checks, strict type checking, live PostgreSQL + security test suites, and production builds on push and pull requests.

## Operational Notes

- `/api/ready` caches database and RLS probes (`rlsEnforced`) for 5 seconds, separates `coreReady` (PostgreSQL `SELECT 1` + `FORCE ROW LEVEL SECURITY` / `aura_tenant_rls` role assumption + Firebase Admin initialized) from `aiCapability` (`AVAILABLE` vs `NOT_CONFIGURED`), and avoids exposing internal model names or raw error details.
- Signed-in workspaces treat PostgreSQL as authoritative; signed-out mode remains strictly browser-local in IndexedDB without background network sync.
- Multi-instance rate limiting (`rate_limit_buckets`), `express-rate-limit` edge guards, and atomic per-workspace monthly AI request & token caps (`ai_usage_ledger`) protect all API and SPA routes; pre-authentication IP rate limiting runs before Firebase token verification on `/api/v1/*` and `/api/*` AI routes.
- **GitHub Repository Settings (CodeQL & Pages):** Use GitHub CodeQL **Default setup** (no competing `.github/workflows/codeql.yml` workflow) to avoid SARIF duplicate-analysis conflicts. Disable automated GitHub Pages builds unless deploying a static marketing bundle, as AURA requires the Express + PostgreSQL server runtime.
