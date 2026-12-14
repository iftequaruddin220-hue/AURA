# Security Summary

This document summarizes the production hardening, dependency remediation, resource-limit enforcement, database Row-Level Security, atomic AI budget controls, and verification status across AURA Analytics.

## 1. Dependency & Lockfile Remediation
- Upgraded direct and transitive packages in `package.json` and `bun.lock` (`express ^4.22.3`, `firebase-admin ^14.6.0`, `vite ^8.4.2`, `express-rate-limit ^8.7.6`, plus `overrides` pinning `body-parser >= 1.20.9`, `source-map-js >= 1.3.0`, and `@grpc/grpc-js >= 1.14.7`).
- Confirmed via `bun audit --audit-level=high` and `bun install --frozen-lockfile` with zero high or critical dependency advisories remaining, keeping the CI audit gate enforced.

## 2. Dataset Upload Quotas & Bounded Response Loading
- Enforced strict dataset ceilings across Zod validation (`src/lib/datasetPersistence.ts`) and row-locked PostgreSQL upload handlers (`server/routes/workspaceRoutes.ts`):
  - `resolveMaxWorkspaceStorageBytes()` and `resolveMaxInMemoryDatasetBytes()` clamp environment overrides so limits cannot exceed `500 MB` workspace storage and `25 MB` response payload caps.
  - Maximum declared and cumulative dataset size (`100 MB` / `MAX_DATASET_BYTE_SIZE`) and row count (`250,000` rows / `MAX_DATASET_ROW_COUNT`) are checked under parent-workspace -> dataset `SELECT ... FOR UPDATE` locks across `upsertWorkspaceDatasetAtomic`, `saveDatasetChunkLocked`, and `finalizeDatasetUploadLocked` so concurrent uploads cannot overshoot quotas or deadlock.
- Enforced `<= 25 MB` full-row response limits (`USE_PAGINATED_CHUNKS`) and `?includeRows=false` metadata-only loading across both `INLINE_JSON` and `CHUNKED_DB` branches on `GET /api/v1/datasets/:id`, plus `chunkLimit <= 16` and cumulative `<= 25 MB` page byte bounds on `GET /api/v1/datasets/:id/chunks`.

## 3. Production Database TLS, Runtime Role Provisioning & Startup RLS Validation
- Hardened `src/db/index.ts` and `src/db/drizzle.config.ts` so `NODE_ENV=production` requires PostgreSQL TLS with certificate verification (`rejectUnauthorized: true`) by default (even before DB connection vars are inspected in `assertProductionDatabaseSecurity`) and wires `SQL_SSL_CA` across runtime pools and Drizzle migrations.
- Added migration `drizzle/0005_rls_hardening.sql` (following `0004_open_quasimodo.sql`) granting `aura_tenant_rls` to the migrating `current_user`, applying default privileges, enabling `FORCE ROW LEVEL SECURITY` on all 13 workspace-scoped tables, scoping pre-membership invite lookup/acceptance under `app.invite_token_hash`, and isolating expired upload purging in `SECURITY DEFINER` function `public.aura_cleanup_abandoned_uploads(timestamp)`.
- Added `scripts/ensureRlsRoleGrant.ts` (invoked automatically by `db:migrate`) and `ensureRlsRoleMembershipForUser` so separate non-owner production `SQL_USER` accounts receive `aura_tenant_rls` membership and required schema/table/sequence/function privileges automatically after migrations.
- Updated `withTenantTransaction(userUid, fn)` in `src/db/index.ts` to fail closed if `SET LOCAL ROLE aura_tenant_rls` cannot execute, wired `verifyStartupDatabaseRls()` into `startServer()` (`server.ts`) to fail fast on startup if a reachable database lacks `FORCE ROW LEVEL SECURITY` or `SQL_USER` role assumption, and added `rlsEnforced` verification (`DB_RLS_MISCONFIGURED` -> HTTP `503`) to `/api/ready` (`server/routes/healthRoutes.ts`).

## 4. Rate Limiting, HTTP Headers, SSRF, Workflows & Hard AI Token Ceilings
- Added `express-rate-limit` middleware (`expressWorkspaceLimiter`, `expressAiLimiter`, `expressStaticLimiter`, `expressHealthLimiter`) alongside `limitPreAuthIpTraffic` and PostgreSQL shared buckets (`rate_limit_buckets`).
- Updated `enforceAiUsageBudget` (`server/middleware/rateLimit.ts`) to compute a conservative worst-case pre-call token estimate via `estimateAiRequestReservedTokens(req)` (based on route `max_completion_tokens`, system/schema overhead, and serialized payload UTF-8 size) and pass `reservedTokens` into `reserveWorkspaceAiBudget` (which also defaults to a non-zero reservation if omitted). Concurrent requests now serialize on `(workspace_id, month_key)` `SELECT ... FOR UPDATE` and cannot exceed either monthly request or monthly token ceilings, while unused reservations are released (`releaseWorkspaceAiReservation`) or reconciled (`reconcileWorkspaceAiUsage`) loudly (`503 AI_USAGE_LEDGER_UNAVAILABLE` on ledger write failure).
- Configured `helmet({ frameguard: { action: 'deny' }, ... })` globally (removing `X-Frame-Options` only in a separate non-production dev preview middleware), tightened `validateSafeExternalHost` (`server/services/connectorProbeService.ts`) with trailing-dot stripping and DNS label TLD checks for `.localhost`, `.local`, and `.internal`, added explicit `permissions: contents: read` to `.github/workflows/ci.yml`, and removed the redundant `.github/workflows/codeql.yml` workflow so GitHub's Default CodeQL setup runs without conflicting SARIF uploads.

## 5. Verification Status

| Check | Execution Context | Result |
|---|---|---|
| Dependency Vulnerability Audit | `bun audit --audit-level=high` (local & CI Run #19) | Passed (0 high/critical vulnerabilities) |
| Secret Scan | `bun run check:secrets` (local & CI Run #19) | Passed |
| Strict Typecheck & Production Build | `npm run lint` (`tsc --noEmit`) & `npm run build` (local & CI Run #19) | Passed (0 errors) |
| Edge Cases, Math Integrity & Dashboard Engine | `npm test` (local & CI Run #19) | Passed (all suites passed) |
| Security & Isolation Unit Suites (Suites 1–12B) | `npx tsx test/apiSecurity.test.ts` (local) | Passed (`122/122` assertions passed) |
| Baseline Live PostgreSQL Suite (Migrations, Concurrency, Audit, RLS) | GitHub Actions CI Run #19 (`REQUIRE_LIVE_DB_TESTS=true`, commit `f161912`) | Passed (verified in CI PostgreSQL) |
| New Live PostgreSQL Assertions (Concurrent Pre-Call AI Token Ceiling + Separate Non-Superuser `SQL_USER` Role Test) | Added in `test/apiSecurity.test.ts` Suite 13I (skipped locally without PostgreSQL daemon) | Pending next CI PostgreSQL run (`REQUIRE_LIVE_DB_TESTS=true`) |
