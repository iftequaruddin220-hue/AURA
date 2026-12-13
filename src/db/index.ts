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
  rawRejectUnauthorized: string | undefined
): PoolConfig['ssl'] {
  const normalized = (rawSsl || '').trim().toLowerCase();
  if (!normalized || normalized === 'false' || normalized === '0' || normalized === 'disable' || normalized === 'off') {
    return false;
  }
  if (normalized === 'no-verify' || normalized === 'allow-self-signed') {
    return { rejectUnauthorized: false };
  }
  const rejectUnauthorized = (rawRejectUnauthorized || 'true').trim().toLowerCase() !== 'false';
  return { rejectUnauthorized };
}

export function buildPoolConfig(): PoolConfig {
  const statementTimeoutRaw = Number(process.env.SQL_STATEMENT_TIMEOUT_MS || '30000');
  const statementTimeout =
    Number.isFinite(statementTimeoutRaw) && statementTimeoutRaw >= 1000
      ? Math.min(Math.floor(statementTimeoutRaw), 300_000)
      : 30_000;

  return {
    host: process.env.SQL_HOST,
    port: parseSqlPort(process.env.SQL_PORT),
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    ssl: parseSqlSsl(process.env.SQL_SSL, process.env.SQL_SSL_REJECT_UNAUTHORIZED),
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
export { pool };
