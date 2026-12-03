import { Router } from 'express';
import { isDatabaseConfigured, pool } from '../../src/db/index.ts';
import { adminAuth, firebaseProjectId } from '../../src/lib/firebase-admin.ts';
import { getPrimaryOpenAiModel, isOpenAiConfigured } from '../services/openaiService.ts';

export const healthRouter = Router();

async function probeDatabaseConnectivity(timeoutMs = 5000): Promise<{
  reachable: boolean;
  latencyMs: number;
  error?: string;
}> {
  if (!isDatabaseConfigured()) {
    return { reachable: false, latencyMs: 0, error: 'Database environment variables are not set.' };
  }
  const start = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      pool.query('SELECT 1'),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`Database ping timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
    return { reachable: true, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      reachable: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'Database connectivity probe failed.',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function computeReadinessState() {
  const dbConfigured = isDatabaseConfigured();
  const dbProbe = await probeDatabaseConnectivity();
  const authConfigured = Boolean(
    adminAuth && firebaseProjectId && firebaseProjectId !== 'remixed-project-id'
  );
  const aiConfigured = isOpenAiConfigured();

  const productionBlockers: string[] = [];
  if (!dbConfigured) {
    productionBlockers.push('PostgreSQL environment (SQL_HOST, SQL_USER, SQL_DB_NAME) is not configured.');
  } else if (!dbProbe.reachable) {
    productionBlockers.push(`PostgreSQL connectivity probe failed: ${dbProbe.error || 'unreachable'}.`);
  }
  if (!authConfigured) {
    productionBlockers.push('Firebase Authentication Admin SDK is not configured.');
  }
  if (!aiConfigured) {
    productionBlockers.push('OPENAI_API_KEY is not configured; live AI synthesis is unavailable.');
  }

  const coreReady = dbConfigured && dbProbe.reachable && authConfigured;
  const productionReady = productionBlockers.length === 0;
  const status = !coreReady ? 'NOT_READY' : aiConfigured ? 'READY' : 'DEGRADED';

  return {
    status,
    storageMode: coreReady ? 'POSTGRESQL_AUTHORITATIVE' : 'BROWSER_LOCAL_ONLY',
    jobMode: coreReady ? 'POSTGRESQL_JOB_TABLE' : 'UNAVAILABLE',
    authMode: authConfigured ? 'FIREBASE_AUTH_VERIFIED' : 'UNCONFIGURED',
    aiProvider: 'openai',
    aiModel: getPrimaryOpenAiModel(),
    aiProviderConfigured: aiConfigured,
    databaseConfigured: dbConfigured,
    databaseReachable: dbProbe.reachable,
    databaseLatencyMs: dbProbe.latencyMs,
    authConfigured,
    coreReady,
    productionReady,
    productionBlockers,
    timestamp: new Date().toISOString(),
  };
}

healthRouter.get('/live', (_req, res) => {
  res.status(200).send('LIVE');
});

healthRouter.get('/health', async (_req, res) => {
  const state = await computeReadinessState();
  res.json({
    ...state,
    healthStatus: state.status === 'NOT_READY' ? 'degraded' : 'ok',
    version: '2.1.0',
    uptimeSeconds: Math.floor(process.uptime()),
  });
});

healthRouter.get('/ready', async (_req, res) => {
  const state = await computeReadinessState();
  const httpStatus = state.productionReady ? 200 : 503;
  res.status(httpStatus).json(state);
});
