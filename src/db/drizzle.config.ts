import fs from 'fs';
import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const sqlHost = process.env.SQL_HOST;
const sqlDbName = process.env.SQL_DB_NAME;
const user = process.env.SQL_ADMIN_USER;
const password = process.env.SQL_ADMIN_PASSWORD;

if (!sqlHost) {
  throw new Error('SQL_HOST must be set in environment variables.');
}
if (!sqlDbName) {
  throw new Error('SQL_DB_NAME must be set in environment variables.');
}
if (!user) {
  throw new Error('SQL_ADMIN_USER must be set in environment variables.');
}
if (!password) {
  throw new Error('SQL_ADMIN_PASSWORD must be set in environment variables.');
}

const rawPort = process.env.SQL_PORT?.trim();
const port = rawPort ? Number(rawPort) : 5432;
if (!Number.isSafeInteger(port) || port <= 0 || port > 65535) {
  throw new Error('SQL_PORT must be an integer between 1 and 65535.');
}

const rawSsl = (process.env.SQL_SSL || '').trim().toLowerCase();
const isProd = process.env.NODE_ENV === 'production';
const rejectUnauthorizedFalse =
  (process.env.SQL_SSL_REJECT_UNAUTHORIZED || 'true').trim().toLowerCase() === 'false';

if (
  isProd &&
  (rawSsl === 'false' ||
    rawSsl === '0' ||
    rawSsl === 'disable' ||
    rawSsl === 'off' ||
    rawSsl === 'no-verify' ||
    rawSsl === 'allow-self-signed' ||
    rejectUnauthorizedFalse)
) {
  throw new Error('Production Drizzle migrations require encrypted PostgreSQL TLS with rejectUnauthorized=true.');
}

const rawCa = process.env.SQL_SSL_CA?.trim();
let ca: string | undefined;
if (rawCa) {
  ca = rawCa.includes('-----BEGIN') ? rawCa.replace(/\\n/g, '\n') : fs.readFileSync(rawCa, 'utf8');
}

const ssl = isProd
  ? ca
    ? { rejectUnauthorized: true, ca }
    : { rejectUnauthorized: true }
  : !rawSsl || rawSsl === 'false' || rawSsl === '0' || rawSsl === 'disable' || rawSsl === 'off'
    ? false
    : rawSsl === 'no-verify' || rawSsl === 'allow-self-signed'
      ? { rejectUnauthorized: false }
      : ca
        ? { rejectUnauthorized: !rejectUnauthorizedFalse, ca }
        : { rejectUnauthorized: !rejectUnauthorizedFalse };

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: {
    host: sqlHost,
    port,
    user,
    password,
    database: sqlDbName,
    ssl,
  },
  verbose: true,
});
