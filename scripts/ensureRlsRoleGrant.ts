import 'dotenv/config';
import { Pool } from 'pg';
import {
  ensureRlsRoleMembershipForUser,
  isProductionEnvironment,
  parseSqlPort,
  parseSqlSsl,
} from '../src/db/index.ts';

async function main() {
  const host = process.env.SQL_HOST?.trim();
  const database = process.env.SQL_DB_NAME?.trim();
  const adminUser = process.env.SQL_ADMIN_USER?.trim();
  const adminPassword = process.env.SQL_ADMIN_PASSWORD;
  const runtimeUser = process.env.SQL_USER?.trim();

  if (!host || !database || !adminUser || adminPassword === undefined) {
    throw new Error('SQL_HOST, SQL_DB_NAME, SQL_ADMIN_USER, and SQL_ADMIN_PASSWORD are required.');
  }
  if (!runtimeUser) {
    console.warn('SQL_USER is not set; skipping automatic aura_tenant_rls role grant for runtime user.');
    return;
  }

  const adminPool = new Pool({
    host,
    port: parseSqlPort(process.env.SQL_PORT),
    user: adminUser,
    password: adminPassword,
    database,
    ssl: parseSqlSsl(process.env.SQL_SSL, process.env.SQL_SSL_REJECT_UNAUTHORIZED, {
      production: isProductionEnvironment(),
      rawCa: process.env.SQL_SSL_CA,
    }),
    max: 2,
    connectionTimeoutMillis: 15_000,
  });

  try {
    await ensureRlsRoleMembershipForUser(adminPool, runtimeUser);
    console.log(`Verified aura_tenant_rls membership and schema privileges for runtime SQL_USER "${runtimeUser}".`);
  } finally {
    await adminPool.end();
  }
}

main().catch((err) => {
  console.error('Failed to ensure aura_tenant_rls role grant:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
