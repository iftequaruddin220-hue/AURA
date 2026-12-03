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
  - `server/routes/healthRoutes.ts`: Consistent `/api/live`, `/api/health`, and `/api/ready` readiness reporting.
  - `server/routes/aiRoutes.ts`: `/api/analyze`, `/api/ask`, `/api/dax-sql` with Zod validation and SQL dialect / DAX column verification.
  - `server/routes/workspaceRoutes.ts`: Authenticated, tenant-isolated `/api/v1/*` endpoints backed by Drizzle ORM + PostgreSQL (`src/db/schema.ts`).

## Persistence Authority

- **Signed-in mode (Firebase Auth + PostgreSQL)**: Datasets, workspaces, invitations, analytical jobs, connectors, historical drift baselines, and server audit logs are stored in PostgreSQL with tenant isolation verified on every request.
- **Signed-out mode (Browser-local)**: Datasets remain strictly in the browser's IndexedDB (with a small localStorage fallback). No unauthenticated server sync occurs.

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

Keep all API keys and database credentials server-side only; never expose them in `VITE_*` variables or client bundles.

## Build, Lint & Test

```sh
npm run lint
npm test
npm run build
npm start
```

## Operational Notes

- `/api/ready` reports HTTP `200` only when PostgreSQL, Firebase Auth, and OpenAI are configured, and returns HTTP `503` with explicit `productionBlockers` otherwise.
- Uploaded files are capped at 50 MB in the client parser.
- Connector adapters for `MYSQL`, `GOOGLE_SHEETS`, `SNOWFLAKE`, and `BIGQUERY` are marked `NOT_IMPLEMENTED` until real drivers/OAuth integrations are added.
- Automated background cron workers are not bundled in the single-process Express runtime; jobs execute synchronously against PostgreSQL when triggered.
