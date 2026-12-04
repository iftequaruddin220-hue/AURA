# AURA Analytics

AURA (Autonomous Unified Reporting & Analytics) is a B2B analytics workspace built around a deterministic browser/TypeScript calculation engine, PostgreSQL + Drizzle ORM multi-tenant persistence, Firebase Authentication, and optional OpenAI narrative synthesis. Profiling, quality audits, star-schema modeling, semantic metrics, root-cause decomposition, forecasting, anomaly detection, and chart aggregation run deterministically; the AI layer only receives pattern-masked summaries rather than raw dataset rows.

## Architecture Overview

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Browser SPA (React 19 + TypeScript + Vite + Tailwind + Recharts)        │
│  AppShell (Sidebar + Topbar + Breadcrumbs)                              │
│  ├── Deterministic Engines (src/lib/*): Profiler, Cleaner, Metrics,     │
│  │   RCA, Forecasting, Scenarios, Anomalies, Dashboard Visual Engine    │
│  ├── Signed-out Mode: Browser-local IndexedDB (zero unauth server sync) │
│  └── Signed-in Mode: Firebase ID Token -> Server-Authoritative API      │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ Authorization: Bearer <Firebase ID Token>
┌───────────────────────────────▼─────────────────────────────────────────┐
│ Express API Server (server.ts + server/*)                               │
│  ├── /api/live, /api/health, /api/ready (Core Readiness vs AI Status)   │
│  ├── /api/analyze, /api/ask, /api/dax-sql (Auth + RBAC + Rate Limit +   │
│  │   Best-Effort Pattern Masking + OpenAI Structured JSON)              │
│  └── /api/v1/* (Workspaces, Chunked/Finalized Datasets, Dashboards,     │
│      Transactional Invitations, Sync Jobs, Baselines, SSRF-Pinned       │
│      Connector Probes, Server Audit Logs)                               │
└───────────────┬──────────────────────────────────────┬──────────────────┘
                │                                      │
   ┌────────────▼────────────┐            ┌────────────▼────────────┐
   │ PostgreSQL (Drizzle ORM)│            │ OpenAI API (Optional)   │
   │ 11 tables + migrations  │            │ Narrative & Draft Code  │
   └─────────────────────────┘            └─────────────────────────┘
```

## Capability Matrix (Honest Maturity Status)

| Feature | Maturity Label | Notes |
|---|---|---|
| CSV / XLSX / TSV / JSON ingestion & profiling | **Implemented** | Client-side parser, international number normalization, and deterministic profiling (`src/lib/`). |
| Deterministic analytics (KPIs, RCA, Forecast, Anomalies, Scenarios, Dashboards) | **Implemented & Unit-Tested** | Covered by `test/edgeCases.test.ts` and `test/dashboardEngine.test.ts`. |
| Firebase Auth + Server Workspace RBAC | **Implemented** | Server verifies Firebase ID tokens via Admin SDK and derives permissions per workspace membership. Requires `FIREBASE_PROJECT_ID` + `VITE_FIREBASE_*` in `.env`. |
| PostgreSQL persistence & staged chunk uploads | **Implemented & DB-Tested** | Staged upload manifest (`UPLOADING -> READY`), UTF-8 chunk sizing, SHA-256 verification, and `/finalize` endpoint backed by Drizzle ORM. |
| Transactional workspace invitations | **Implemented & DB-Tested** | Single-use SHA-256 hashed tokens redeemed inside an atomic DB transaction. |
| Ask AURA / Executive Briefing AI synthesis | **Optional (Implemented)** | Requires `OPENAI_API_KEY`; deterministic analytics work without it. Pattern masking is best-effort regex masking, not compliance-grade DLP. |
| DAX / SQL Studio generation | **Draft Only** | Outputs `DRAFT_UNVALIDATED` code with static dialect warnings; never executed automatically. |
| REST API & PostgreSQL connectors | **Probe-Only** | DNS-pinned SSRF-guarded HTTPS/TCP reachability probes (`NETWORK_REACHABLE`); SQL authentication and automated data sync are not implemented. |
| MySQL / Google Sheets / Snowflake / BigQuery connectors | **Not Implemented** | Explicitly return `NOT_IMPLEMENTED`. |
| Power BI screen | **Preview & Export Helper** | External embed URL preview and DAX/M export helper only (no Entra ID / server embed-token flow). |
| Analytical jobs (`DATASET_AUDIT`, `BASELINE_SNAPSHOT`, `SCHEMA_VALIDATION`) | **Synchronous Operations** | Execute synchronously inside authenticated requests and persist `COMPLETED` / `FAILED` rows; no background worker queue is bundled. |
| Saved analysis bookmarks (`My Saved Insights`) | **Local-Only** | Stored on the current browser device via IndexedDB (`Device-local storage`). |

## Package Manager & Reproducible Setup

This repository uses **Bun** with a committed `bun.lock` lockfile (Node.js 20.19+ / 22+ is supported for runtime scripts).

```sh
bun install --frozen-lockfile
bun run dev
```

Open `http://localhost:3000`. Configure environment variables in `.env` (see `.env.example`):

- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`: PostgreSQL runtime connection settings.
- `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`: PostgreSQL admin credentials for Drizzle migrations.
- `FIREBASE_PROJECT_ID` & `GOOGLE_APPLICATION_CREDENTIALS`: Server-side Firebase Admin configuration (Application Default Credentials are provided automatically on GCP / Cloud Run).
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`: Client-side Firebase Web SDK settings for Google Sign-In.
- `BOOTSTRAP_OWNER_EMAIL`: Optional one-time initial `Owner` promotion (requires `email_verified === true` and zero existing `Owner` rows in `users`, serialized via transaction advisory lock).
- `OPENAI_API_KEY`, `OPENAI_MODEL`: Optional OpenAI configuration for narrative synthesis and DAX/SQL drafting.

Keep all private keys, service-account JSON files, and database credentials out of version control and never expose secrets via `VITE_*`.

## Database Migrations

Committed Drizzle SQL migrations live in `drizzle/` (configured via `src/db/drizzle.config.ts`).

```sh
bun run db:generate   # Generate incremental SQL migrations from src/db/schema.ts
bun run db:migrate    # Apply committed migrations to PostgreSQL
```

## Verification, Secret Scanning & CI

```sh
bun run check:secrets # Scan tracked files for API keys, PEM keys, and credential files
bun run lint          # TypeScript type checking (tsc --noEmit)
bun run test          # Secret scan + edgeCases + dashboardEngine + apiSecurity suites
bun run build         # Production frontend (Vite) and server (esbuild) bundle
bun run start         # Run compiled production server
```

GitHub Actions CI (`.github/workflows/ci.yml`) runs frozen-lockfile installation, secret scanning, migration presence checks, type checking, all test suites, and production builds on push and pull requests.

## Operational Notes

- `/api/ready` separates `coreReady` (PostgreSQL `SELECT 1` + Firebase Admin initialized) from `aiCapability` (`AVAILABLE` vs `NOT_CONFIGURED`). It returns HTTP `200` when `coreReady` is true and HTTP `503` otherwise, without leaking raw database error messages.
- Signed-in workspaces treat PostgreSQL as authoritative; signed-out mode remains strictly browser-local in IndexedDB without background network sync.
- Rate limiting on `/api/analyze`, `/api/ask`, and `/api/dax-sql` currently uses a single-process memory store; add a shared store (e.g., Redis) before horizontally scaling across multiple instances.
