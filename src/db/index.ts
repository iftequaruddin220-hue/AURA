import fs from 'fs';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const TENANT_RLS_TABLES = [
  'workspaces',
  'workspace_members',
  'datasets',
  'dataset_chunks',
  'dashboards',
  'dashboard_versions',
  'jobs',
  'invitations',
  'historical_baselines',
  'connectors',
  'saved_insights',
  'audit_logs',
  'ai_usage_ledger',
] as const;

export function isDatabaseConfigured(): boolean {
  return Boolean(
    process.env.SQL_HOST?.trim() &&
    process.env.SQL_USER?.trim() &&
    process.env.SQL_PASSWORD !== undefined &&
    process.env.SQL_DB_NAME?.trim()
  );
}

export function isProductionEnvironment(env: NodeJS.ProcessEnv = process.env): boolean {
  const isBundledServer = Boolean(typeof process !== 'undefined' && process.argv?.[1]?.endsWith('server.cjs'));
  if (env.NODE_ENV === 'production') return true;
  if (isBundledServer && env.NODE_ENV !== 'development') return true;
  return false;
}

export function parseSqlPort(rawPort: string | undefined): number {
  if (!rawPort?.trim()) return 5432;
  const parsed = Number(rawPort.trim());
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > 65535) {
    throw new Error('SQL_PORT must be an integer between 1 and 65535.');
  }
  return parsed;
}

export function resolveSqlCa(rawCa: string | undefined): string | undefined {
  const trimmed = rawCa?.trim();
  if (!trimmed) return undefined;
  if (trimmed.includes('-----BEGIN')) {
    return trimmed.replace(/\\n/g, '\n');
  }
  try {
    return fs.readFileSync(trimmed, 'utf8');
  } catch (error) {
    throw new Error('Invalid SQL_SSL_CA configuration: unable to read CA certificate.', { cause: error });
  }
}

export function parseSqlSsl(
  rawSsl: string | undefined,
  rawRejectUnauthorized: string | undefined,
  options?: { production?: boolean; rawCa?: string }
): PoolConfig['ssl'] {
  const production = options?.production ?? isProductionEnvironment();
  const normalized = (rawSsl || '').trim().toLowerCase();
  const rejectUnauthorizedExplicitFalse =
    (rawRejectUnauthorized || '').trim().toLowerCase() === 'false';
  const ca = resolveSqlCa(options?.rawCa ?? process.env.SQL_SSL_CA);

  if (production) {
    if (
      normalized === 'false' ||
      normalized === '0' ||
      normalized === 'disable' ||
      normalized === 'off'
    ) {
      throw new Error(
        'Invalid production database configuration: SQL_SSL cannot be disabled in production.'
      );
    }
    if (
      normalized === 'no-verify' ||
      normalized === 'allow-self-signed' ||
      rejectUnauthorizedExplicitFalse
    ) {
      throw new Error(
        'Invalid production database configuration: PostgreSQL TLS certificate verification (rejectUnauthorized=true) is mandatory in production.'
      );
    }
    return ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: true };
  }

  if (
    !normalized ||
    normalized === 'false' ||
    normalized === '0' ||
    normalized === 'disable' ||
    normalized === 'off'
  ) {
    return false;
  }
  if (normalized === 'no-verify' || normalized === 'allow-self-signed') {
    return { rejectUnauthorized: false };
  }
  const rejectUnauthorized = !rejectUnauthorizedExplicitFalse;
  return ca ? { rejectUnauthorized, ca } : { rejectUnauthorized };
}

export function assertProductionDatabaseSecurity(env: NodeJS.ProcessEnv = process.env): void {
  if (!isProductionEnvironment(env)) return;
  parseSqlSsl(env.SQL_SSL, env.SQL_SSL_REJECT_UNAUTHORIZED, {
    production: true,
    rawCa: env.SQL_SSL_CA,
  });
}

export function buildPoolConfig(): PoolConfig {
  const statementTimeoutRaw = Number(process.env.SQL_STATEMENT_TIMEOUT_MS || '30000');
  const statementTimeout =
    Number.isFinite(statementTimeoutRaw) && statementTimeoutRaw >= 1000
      ? Math.min(Math.floor(statementTimeoutRaw), 300_000)
      : 30_000;

  // Enforce production TLS only when PostgreSQL is configured (or explicitly misconfigured)
  // so builds/unconfigured previews without DB env vars do not crash at module import time.
  const productionTls = isProductionEnvironment() && isDatabaseConfigured();

  return {
    host: process.env.SQL_HOST,
    port: parseSqlPort(process.env.SQL_PORT),
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    ssl: parseSqlSsl(process.env.SQL_SSL, process.env.SQL_SSL_REJECT_UNAUTHORIZED, {
      production: productionTls,
      rawCa: process.env.SQL_SSL_CA,
    }),
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
    statement_timeout: statementTimeout,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err instanceof Error ? err.message : 'Unknown error');
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Executes a database transaction bound to the authenticated user's PostgreSQL RLS context
 * (`app.current_user_uid`) and fails closed unless `SET LOCAL ROLE aura_tenant_rls` succeeds,
 * ensuring superuser/BYPASSRLS privileges are always dropped and tenant RLS is enforced.
 */
export async function withTenantTransaction<T>(
  userUid: string,
  fn: (tx: DbTransaction) => Promise<T>
): Promise<T> {
  if (!userUid?.trim()) {
    throw new Error('Tenant transaction requires an authenticated userUid.');
  }
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.current_user_uid', ${userUid}, true)`);
    await tx.execute(sql`SET LOCAL ROLE aura_tenant_rls`);
    return fn(tx);
  });
}

/**
 * Verifies at SQL level that `aura_tenant_rls` exists without bypass privileges,
 * all tenant tables enforce FORCE ROW LEVEL SECURITY, and the runtime database login can assume `aura_tenant_rls`.
 */
export async function verifyDatabaseRlsEnforcement(): Promise<{
  roleValid: boolean;
  canAssumeRole: boolean;
  forcedTablesCount: number;
  missingForcedTables: string[];
}> {
  const roleRes = await pool.query<{ rolsuper: boolean; rolbypassrls: boolean }>(
    `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'aura_tenant_rls' LIMIT 1`
  );
  const roleRow = roleRes.rows[0];
  const roleValid = Boolean(roleRow && !roleRow.rolsuper && !roleRow.rolbypassrls);

  const tablesRes = await pool.query<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(
    `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relname = ANY($1::text[])`,
    [[...TENANT_RLS_TABLES]]
  );
  const tableMap = new Map(tablesRes.rows.map((r) => [r.relname, r]));
  const missingForcedTables = TENANT_RLS_TABLES.filter((name) => {
    const info = tableMap.get(name);
    return !info || !info.relrowsecurity || !info.relforcerowsecurity;
  });

  let canAssumeRole = false;
  try {
    await withTenantTransaction('__rls_probe__', async (tx) => {
      const res = await tx.execute(sql`SELECT current_user AS active_role`);
      const activeRole = (res.rows?.[0] as { active_role?: string } | undefined)?.active_role;
      canAssumeRole = activeRole === 'aura_tenant_rls';
    });
  } catch {
    canAssumeRole = false;
  }

  return {
    roleValid,
    canAssumeRole,
    forcedTablesCount: TENANT_RLS_TABLES.length - missingForcedTables.length,
    missingForcedTables,
  };
}

function quotePgIdentifier(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`;
}

/**
 * Ensures the target runtime PostgreSQL role has membership in `aura_tenant_rls` plus
 * required schema, table, sequence, and helper-function privileges when `SQL_USER` differs from `SQL_ADMIN_USER`.
 */
export async function ensureRlsRoleMembershipForUser(
  executor: Pick<Pool, 'query'>,
  targetRole: string
): Promise<void> {
  const roleName = targetRole.trim();
  if (!roleName) {
    throw new Error('Target PostgreSQL role name is required.');
  }
  const roleExists = await executor.query(
    `SELECT 1 FROM pg_roles WHERE rolname = $1 LIMIT 1`,
    [roleName]
  );
  if (roleExists.rows.length === 0) {
    throw new Error(`Configured runtime database role "${roleName}" does not exist in PostgreSQL.`);
  }

  const rlsRoleExists = await executor.query(
    `SELECT 1 FROM pg_roles WHERE rolname = 'aura_tenant_rls' LIMIT 1`
  );
  if (rlsRoleExists.rows.length === 0) {
    throw new Error('PostgreSQL role aura_tenant_rls does not exist. Apply migrations first.');
  }

  const quotedRole = quotePgIdentifier(roleName);
  await executor.query(`GRANT aura_tenant_rls TO ${quotedRole}`);
  await executor.query(`GRANT USAGE ON SCHEMA public TO ${quotedRole}`);
  await executor.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${quotedRole}`);
  await executor.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${quotedRole}`);
  await executor.query(`GRANT EXECUTE ON FUNCTION public.aura_current_uid() TO ${quotedRole}`);
  await executor.query(`GRANT EXECUTE ON FUNCTION public.aura_has_workspace_access(text) TO ${quotedRole}`);
  await executor.query(`GRANT EXECUTE ON FUNCTION public.aura_current_invite_token_hash() TO ${quotedRole}`);
  await executor.query(`GRANT EXECUTE ON FUNCTION public.aura_cleanup_abandoned_uploads(timestamp) TO ${quotedRole}`);
}

/**
 * Validates at server startup that a configured & reachable PostgreSQL database enforces
 * `FORCE ROW LEVEL SECURITY` on all tenant tables and allows the active `SQL_USER` to assume `aura_tenant_rls`.
 */
export async function verifyStartupDatabaseRls(options?: {
  failOnUnreachable?: boolean;
}): Promise<{ checked: boolean; reachable: boolean; enforced: boolean }> {
  if (!isDatabaseConfigured()) {
    return { checked: false, reachable: false, enforced: false };
  }
  try {
    await pool.query('SELECT 1');
  } catch (error) {
    if (options?.failOnUnreachable) {
      throw new Error('PostgreSQL is configured as required at startup but is unreachable.', {
        cause: error,
      });
    }
    console.warn(
      JSON.stringify({
        level: 'warn',
        event: 'startup_db_unreachable_relying_on_readiness_gate',
      })
    );
    return { checked: false, reachable: false, enforced: false };
  }

  const rls = await verifyDatabaseRlsEnforcement();
  if (!rls.roleValid || !rls.canAssumeRole || rls.missingForcedTables.length > 0) {
    throw new Error(
      `PostgreSQL RLS startup verification failed: roleValid=${rls.roleValid}, canAssumeRole=${rls.canAssumeRole}, missingForcedTables=[${rls.missingForcedTables.join(', ')}]. Ensure migrations are applied and GRANT aura_tenant_rls TO the configured SQL_USER.`
    );
  }
  return { checked: true, reachable: true, enforced: true };
}

export { pool };
