# Security Summary

This document summarizes the production hardening, dependency remediation, resource-limit enforcement, database Row-Level Security, atomic AI budget controls, and verification status across AURA Analytics.

## 1. Dependency & Lockfile Remediation
- Upgraded direct and transitive packages in `package.json` and `bun.lock` (`express ^4.22.3`, `firebase-admin ^14.6.0`, `vite ^8.4.2`, `express-rate-limit ^8.3.1`, plus `overrides` pinning `body-parser >= 1.20.9`, `source-map-js >= 1.3.0`, and `@grpc/grpc-js >= 1.14.7`).
- Confirmed via `bun audit --audit-level=high` and `bun install --frozen-lockfile` with zero high or critical dependency advisories remaining, keeping the CI audit gate enforced.

## 2. Dataset Upload Quotas & Bounded Response Loading
- Enforced strict dataset ceilings across Zod validation (`src/lib/datasetPersistence.ts`) and row-locked PostgreSQL upload handlers (`server/routes/workspaceRoutes.ts`):
  - `resolveMaxWorkspaceStorageBytes()` and `resolveMaxInMemoryDatasetBytes()` clamp environment overrides so limits cannot exceed `500 MB` workspace storage and `25 MB` response payload caps.
  - Maximum declared and cumulative dataset size (`100 MB` / `MAX_DATASET_BYTE_SIZE`) and row count (`250,000` rows / `MAX_DATASET_ROW_COUNT`) are checked under parent-workspace -> dataset `SELECT ... FOR UPDATE` locks across `upsertWorkspaceDatasetAtomic`, `saveDatasetChunkLocked`, and `finalizeDatasetUploadLocked` so concurrent uploads cannot overshoot quotas or deadlock.
- Enforced `<= 25 MB` full-row response limits (`USE_PAGINATED_CHUNKS`) and `?includeRows=false` metadata-only loading across both `INLINE_JSON` and `CHUNKED_DB` branches on `GET /api/v1/datasets/:id`, plus `chunkLimit <= 16` and cumulative `<= 25 MB` page byte bounds on `GET /api/v1/datasets/:id/chunks`.

## 3. Production Database TLS & Enforced Row-Level Security (RLS)
- Hardened `src/db/index.ts` and `src/db/drizzle.config.ts` so `NODE_ENV=production` requires PostgreSQL TLS with certificate verification (`rejectUnauthorized: true`) by default (even before DB connection vars are inspected in `assertProductionDatabaseSecurity`) and wires `SQL_SSL_CA` across runtime pools and Drizzle migrations.
- Added migration `drizzle/0005_rls_hardening.sql` (following `0004_open_quasimodo.sql`) granting `aura_tenant_rls` to the migrating `current_user`, applying default privileges, enabling `FORCE ROW LEVEL SECURITY` on all 13 workspace-scoped tables (`workspaces`, `workspace_members`, `datasets`, `dataset_chunks`, `dashboards`, `dashboard_versions`, `jobs`, `invitations`, `historical_baselines`, `connectors`, `saved_insights`, `audit_logs`, `ai_usage_ledger`), scoping pre-membership invite lookup/acceptance under `app.invite_token_hash`, and isolating expired upload purging in `SECURITY DEFINER` function `public.aura_cleanup_abandoned_uploads(timestamp)`.
- Updated `withTenantTransaction(userUid, fn)` in `src/db/index.ts` to fail closed if `SET LOCAL ROLE aura_tenant_rls` cannot execute, routed all workspace, user-provisioning (`src/db/users.ts`), invitation (`server/services/invitationService.ts`), and workspace API handlers through `withTenantTransaction`, and added `verifyDatabaseRlsEnforcement()` to validate role non-bypass and `FORCE ROW LEVEL SECURITY` coverage directly against PostgreSQL.

## 4. Rate Limiting, HTTP Headers, SSRF & Atomic AI Spend Controls
- Added `express-rate-limit` middleware (`expressWorkspaceLimiter`, `expressAiLimiter`, `expressStaticLimiter`) alongside `limitPreAuthIpTraffic` and PostgreSQL shared buckets (`rate_limit_buckets`).
- Updated `enforceAiUsageBudget` and `server/routes/aiRoutes.ts` to reserve monthly quota atomically via `reserveWorkspaceAiBudget` (`SELECT ... FOR UPDATE` on `(workspace_id, month_key)` inside `withTenantTransaction`), release unused reservations on validation/unconfigured/provider failures (`releaseWorkspaceAiReservation`), and reconcile actual tokens loudly via `reconcileWorkspaceAiUsage` (throwing `AiUsageLedgerError` -> HTTP `503 AI_USAGE_LEDGER_UNAVAILABLE` rather than swallowing ledger errors).
- Configured `helmet({ frameguard: { action: 'deny' }, ... })` globally (removing `X-Frame-Options` only in a separate non-production dev preview middleware), tightened `validateSafeExternalHost` (`server/services/connectorProbeService.ts`) with trailing-dot stripping and DNS label TLD checks for `.localhost`, `.local`, and `.internal`, and added explicit `permissions: contents: read` to `.github/workflows/ci.yml`.

## 5. Verification Status

| Check | Execution Context | Result |
|---|---|---|
| Dependency Vulnerability Audit | `bun audit --audit-level=high` (local) | Passed (0 high/critical vulnerabilities) |
| Secret Scan | `bun run check:secrets` (local) | Passed |
| Strict Typecheck & Production Build | `npm run lint` (`tsc --noEmit`) & `npm run build` (local) | Passed (0 errors) |
| Edge Cases, Math Integrity & Dashboard Engine | `npm test` (local) | Passed (all suites passed) |
| Security & Isolation Unit Suites (Suites 1–12B) | `npx tsx test/apiSecurity.test.ts` (local) | Passed (`120/120` assertions passed) |
| Live PostgreSQL Multi-Tenant, Concurrency & RLS Suite (Suite 13 / 13I) | Skipped locally (PostgreSQL daemon is not running in this container); enforced by `REQUIRE_LIVE_DB_TESTS=true` in `.github/workflows/ci.yml` | Pending CI PostgreSQL run |
