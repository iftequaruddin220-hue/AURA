# Security Summary

This document summarizes the production hardening, dependency remediation, resource-limit enforcement, database security, and concurrency protections implemented across AURA Analytics.

## 1. Dependency & Lockfile Remediation
- Upgraded direct and transitive packages in `package.json` and `bun.lock` (`express ^4.22.3`, `firebase-admin ^14.6.0`, `vite ^8.4.2`, plus `overrides` pinning `body-parser >= 1.20.9`, `source-map-js >= 1.3.0`, and `@grpc/grpc-js >= 1.14.7`).
- Confirmed via `bun audit --audit-level=high` and `bun install --frozen-lockfile` with zero high or critical dependency advisories remaining, keeping the CI audit gate enforced.

## 2. Dataset Upload Resource Limits & Bounded Chunk Loading
- Enforced strict dataset ceilings across both Zod validation (`src/lib/datasetPersistence.ts`) and row-locked PostgreSQL upload handlers (`server/routes/workspaceRoutes.ts`):
  - Maximum declared & cumulative dataset size: `100 MB` (`MAX_DATASET_BYTE_SIZE = 100_000_000`) enforced per chunk (`saveDatasetChunkLocked`) and re-verified transactionally during finalization (`finalizeDatasetUploadLocked`) against `expectedByteSize` so chunked uploads cannot exceed declared sizes.
  - Maximum cumulative dataset row count: `250,000` rows (`MAX_DATASET_ROW_COUNT = 250_000`).
  - Workspace-level aggregate storage quota: `500 MB` (`MAX_WORKSPACE_STORAGE_BYTES = 500_000_000`) checked transactionally inside dataset creation/updates (`getWorkspaceUsedStorageBytes`).
- Added a `25 MB` full-row response guard on `GET /api/v1/datasets/:id` (`USE_PAGINATED_CHUNKS`) and a paginated `GET /api/v1/datasets/:id/chunks` endpoint (`chunkOffset`, `chunkLimit`), updated `src/lib/storageEngine.ts` to hydrate `CHUNKED_DB` datasets incrementally.

## 3. Production Database TLS & Row-Level Security (RLS)
- Hardened `src/db/index.ts` and `src/db/drizzle.config.ts` so `NODE_ENV=production` requires PostgreSQL TLS with certificate verification (`rejectUnauthorized: true`) by default and fails fast (`assertProductionDatabaseSecurity`) if TLS or certificate verification is disabled. Optional custom CA support is exposed via `SQL_SSL_CA`.
- Added migration `drizzle/0004_open_quasimodo.sql` enabling PostgreSQL Row-Level Security across 13 tenant-scoped workspace tables (`workspaces`, `workspace_members`, `datasets`, `dataset_chunks`, `dashboards`, `dashboard_versions`, `jobs`, `invitations`, `historical_baselines`, `connectors`, `saved_insights`, `audit_logs`, `ai_usage_ledger`) using `aura_current_uid()` and `aura_has_workspace_access(text)`.
- Added `withTenantTransaction(userUid, fn)` in `src/db/index.ts`, which binds `app.current_user_uid` transactionally and switches via `SET LOCAL ROLE aura_tenant_rls` (`NOSUPERUSER NOBYPASSRLS`) for workspace-scoped reads and mutations.

## 4. Pre-Auth Rate Limiting, Shared Buckets & AI Spend Controls
- Added `rate_limit_buckets` and `ai_usage_ledger` PostgreSQL tables (`src/db/schema.ts`, `drizzle/0004_open_quasimodo.sql`).
- Added `limitPreAuthIpTraffic` before `requireAuth` on `/api/v1/*` and all `/api/*` AI routes to stop unauthenticated and forged-token request floods before Firebase token verification.
- Added shared PostgreSQL rate-limiting middleware (`enforceSharedWorkspaceRateLimit`, `enforceSharedAiRateLimit`) and monthly per-workspace AI request/token budget enforcement (`checkWorkspaceAiBudget`, `recordWorkspaceAiUsage`, `enforceAiUsageBudget`).

## 5. Transactional Audit Logging & Invitation Expiry Persistence
- Configured `recordServerAuditLog` (`server/services/auditService.ts`) to require transactional persistence for critical workspace mutations (`MANDATORY_AUDIT_ACTIONS`) so audit write failures roll back mutations rather than silently dropping audit trails.
- Updated `redeemWorkspaceInvitation` (`server/services/invitationService.ts`) to lock the invitation row (`FOR UPDATE`), persist `status = 'EXPIRED'` cleanly inside the committed transaction, and return/throw `INVITATION_EXPIRED` afterwards without rolling back the status transition.

## 6. Frontend Auth Session Race Guard
- Updated `src/contexts/AuthContext.tsx` with a request sequence guard (`profileRequestSeqRef`) and unmount check (`isMountedRef`) so slow `/api/v1/auth/me` responses from previous auth transitions or post-sign-out requests cannot overwrite active session state.

## PoC Verification

| Security Control / Check | Verification Method | Result |
|---|---|---|
| High/Critical Dependency Audit | `bun audit --audit-level=high` & `bun install --frozen-lockfile` | Passed (0 high/critical vulnerabilities across 559 packages) |
| Production DB TLS Fail-Closed Rules | `parseSqlSsl(..., { production: true })` & `assertProductionDatabaseSecurity()` unit checks in `test/apiSecurity.test.ts` | Passed (rejects disabled TLS or `rejectUnauthorized=false`) |
| Pre-Auth IP Flooding Protection | `limitPreAuthIpTraffic` HTTP `429 IP_RATE_LIMIT_EXCEEDED` test before auth & unauthenticated route probes in `test/apiSecurity.test.ts` | Passed |
| Dataset Byte & Row Schema Ceilings | `saveDatasetRequestSchema` overshoot checks (`> 100 MB` and `> 250,000` rows) in `test/apiSecurity.test.ts` | Passed |
| Server-Side DLP, SSRF, Auth, Mandatory Audit Policy | Suites 1–12B in `test/apiSecurity.test.ts` (`118/118` assertions) & secret scanner (`scripts/checkSecrets.mjs`) | Passed (`118/118` passed, `0` failed) |
| Live PostgreSQL Multi-Tenant RLS, Chunk Overshoot, Storage Quota, AI Ledger & Expiry | Suite 13 & Suite 13I in `test/apiSecurity.test.ts` | Implemented & ready for PostgreSQL CI execution (skipped in local preview container where PostgreSQL daemon is not running) |
| Strict Typecheck, Math Integrity & Bundle Build | `tsc --noEmit`, `npm test`, and `npm run build` | Passed (`0` errors) |
