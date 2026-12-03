# AURA Analytics

AURA is an autonomous data analytics workspace with a deterministic calculation engine, PostgreSQL multi-tenant persistence, Firebase Authentication, and optional OpenAI (ChatGPT)-powered narrative synthesis. Data profiling, quality audits, star-schema modeling, semantic metrics, forecasting, and root-cause analysis execute deterministically; the AI layer receives redacted analytical summaries rather than raw dataset rows.

## Architecture

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Recharts.
- **Modular Backend (`server.ts` + `server/`)**:
  - `server/middleware/auth.ts`: Firebase ID token verification and server-enforced workspace RBAC (`Viewer < Analyst < Editor < Admin < Owner`).
  - `server/middleware/rateLimit.ts`: Per-user / per-IP AI rate limiting.
  - `server/services/dlpService.ts`: Server-side Data Loss Prevention (DLP) redaction for emails, phones, SSNs, credit cards, and credentials before any OpenAI call.
  - `server/services/openaiService.ts`: OpenAI structured JSON client with configurable model fallback (`OPENAI_MODEL`, `OPENAI_FALLBACK_MODELS`).
  - `server/services/invitationService.ts`: Cryptographically secure 256-bit single-use workspace invitation tokens stored only as SHA-256 hashes.
  - `server/services/connectorProbeService.ts`: SSRF-protected connectivity probes for `REST_API` and `POSTGRESQL`, returning explicit `NOT_IMPLEMENTED` for unsupported adapters.
  - `server/routes/healthRoutes.ts`: Consistent `/api/live`, `/api/health`, and `/api/ready` readiness reporting with a live PostgreSQL `SELECT 1` probe and Firebase Admin initialization check.
  - `server/routes/aiRoutes.ts`: Authenticated, workspace-authorized `/api/analyze`, `/api/ask`, `/api/dax-sql` with `requireAuth`, `requireWorkspaceRole('Viewer')`, Zod validation, and SQL dialect / DAX column verification.
  - `server/routes/workspaceRoutes.ts`: Authenticated, tenant-isolated `/api/v1/*` endpoints backed by Drizzle ORM + PostgreSQL (`src/db/schema.ts`), including chunked dataset uploads (`/api/v1/datasets/:id/chunks`), persisted dashboards (`/api/v1/dashboards`), and distinct synchronous analytical jobs.

## Persistence Authority

- **Signed-in mode (Firebase Auth + PostgreSQL)**: Datasets (inline for small payloads, chunked into `dataset_chunks` for large uploads up to 50 MB within the 2 MB JSON request limit), saved dashboards, workspaces, invitations, analytical jobs, connectors, historical drift baselines, and server audit logs are stored in PostgreSQL with tenant isolation verified on every request.
- **Signed-out mode (Browser-local)**: Datasets and dashboards remain strictly in the browser's IndexedDB (with a small localStorage fallback). No unauthenticated server sync or server AI calls occur.

## Run Locally

Prerequisites: Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev
```

Open `http://localhost:3000`. Configure environment variables in `.env` (see `.env.example`):

- `OPENAI_API_KEY`: Enables OpenAI executive narratives, Ask Data, and DAX/SQL draft synthesis (optional; deterministic analytics work without it).
- `OPENAI_MODEL`: Primary OpenAI model (default: `gpt-4o-mini`).
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`: PostgreSQL connection settings for Cloud SQL / Postgres persistence.
- `FIREBASE_PROJECT_ID` & `GOOGLE_APPLICATION_CREDENTIALS`: Server-side Firebase Admin configuration (Application Default Credentials are used automatically on GCP / Cloud Run).
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`: Client-side Firebase Web SDK settings for Google Sign-In.
- `BOOTSTRAP_OWNER_EMAIL`: Optional email address for one-time initial `Owner` promotion (requires `email_verified === true` and zero existing `Owner` rows in `users`).

Keep all API keys, service account files, and database credentials server-side only; never expose them in `VITE_*` variables or client bundles.

## Database Migrations

Committed Drizzle SQL migrations live in `drizzle/` (configured via `src/db/drizzle.config.ts`).

```sh
npm run db:generate   # Generate SQL migrations from src/db/schema.ts
npm run db:migrate    # Apply committed migrations to PostgreSQL
```

## Build, Lint & Test

```sh
npm run lint
npm test
npm run build
npm start
```

## Operational Notes

- `/api/ready` runs a live PostgreSQL `SELECT 1` connectivity check and verifies Firebase Admin + OpenAI readiness; it returns HTTP `200` only when all checks pass and HTTP `503` with explicit `productionBlockers` otherwise.
- Uploaded files are capped at 50 MB in the client parser and automatically split into ~450 KB chunks when synced to PostgreSQL so the Express JSON limit remains tightly bounded at 2 MB.
- `REST_API` connector probes require `https://` and block private/loopback/metadata IP ranges; `POSTGRESQL` probes verify TCP reachability only (not SQL auth or sync); `MYSQL`, `GOOGLE_SHEETS`, `SNOWFLAKE`, and `BIGQUERY` return `NOT_IMPLEMENTED`.
- Automated background cron workers are not bundled in the single-process Express runtime; jobs execute synchronously against PostgreSQL when triggered.

