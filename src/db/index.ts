import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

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

export function parseSqlSsl(
  rawSsl: string | undefined,
  rawRejectUnauthorized: string | undefined,
  options?: { production?: boolean }
): PoolConfig['ssl'] {
  const production = options?.production ?? isProductionEnvironment();
  const normalized = (rawSsl || '').trim().toLowerCase();
  const rejectUnauthorizedExplicitFalse =
    (rawRejectUnauthorized || '').trim().toLowerCase() === 'false';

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
    const ca = process.env.SQL_SSL_CA?.trim();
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
  const ca = process.env.SQL_SSL_CA?.trim();
  return ca ? { rejectUnauthorized, ca } : { rejectUnauthorized };
}

export function assertProductionDatabaseSecurity(env: NodeJS.ProcessEnv = process.env): void {
  if (!isProductionEnvironment(env)) return;
  if (!isDatabaseConfigured()) return;
  parseSqlSsl(env.SQL_SSL, env.SQL_SSL_REJECT_UNAUTHORIZED, { production: true });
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
 * (`app.current_user_uid`) and drops superuser/BYPASSRLS privileges via `SET LOCAL ROLE aura_tenant_rls`
 * when the restricted role is present so tenant isolation is enforced directly at the SQL layer.
 */
export async function withTenantTransaction<T>(
  userUid: string,
  fn: (tx: DbTransaction) => Promise<T>
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.current_user_uid', ${userUid}, true)`);
    await tx.execute(sql`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aura_tenant_rls') THEN
          EXECUTE 'SET LOCAL ROLE aura_tenant_rls';
        END IF;
      EXCEPTION WHEN insufficient_privilege THEN
        NULL;
      END $$;
    `);
    return fn(tx);
  });
}

export { pool };
