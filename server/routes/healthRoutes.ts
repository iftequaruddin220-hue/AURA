import { Router } from 'express';
import { isDatabaseConfigured, pool } from '../../src/db/index.ts';
import { adminAuth, firebaseProjectId } from '../../src/lib/firebase-admin.ts';
import { getPrimaryOpenAiModel, isOpenAiConfigured } from '../services/openaiService.ts';

export const healthRouter = Router();

async function probeDatabaseConnectivity(timeoutMs = 5000): Promise<{
  reachable: boolean;
  latencyMs: number;
  errorCode?: 'DB_UNCONFIGURED' | 'DB_TIMEOUT' | 'DB_UNREACHABLE';
}> {
  if (!isDatabaseConfigured()) {
    return { reachable: false, latencyMs: 0, errorCode: 'DB_UNCONFIGURED' };
  }
  const start = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      pool.query('SELECT 1'),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('DB_TIMEOUT')), timeoutMs);
      }),
    ]);
    return { reachable: true, latencyMs: Date.now() - start };
  } catch (err) {
    const isTimeout = err instanceof Error && err.message === 'DB_TIMEOUT';
    console.error(
      JSON.stringify({
        level: 'warn',
        event: 'database_readiness_probe_failed',
        errorCode: isTimeout ? 'DB_TIMEOUT' : 'DB_UNREACHABLE',
        latencyMs: Date.now() - start,
      })
    );
    return {
      reachable: false,
      latencyMs: Date.now() - start,
      errorCode: isTimeout ? 'DB_TIMEOUT' : 'DB_UNREACHABLE',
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

  const coreBlockers: string[] = [];
  const optionalNotices: string[] = [];

  if (!dbConfigured) {
    coreBlockers.push('DB_UNCONFIGURED: PostgreSQL environment variables are not set.');
  } else if (!dbProbe.reachable) {
    coreBlockers.push(`${dbProbe.errorCode || 'DB_UNREACHABLE'}: PostgreSQL connectivity probe did not succeed.`);
  }
  if (!authConfigured) {
    coreBlockers.push('AUTH_UNCONFIGURED: Firebase Admin authentication verification is not configured.');
  }
  if (!aiConfigured) {
    optionalNotices.push('AI_NOT_CONFIGURED: OPENAI_API_KEY is not set; deterministic analytics remain available.');
  }

  const coreReady = dbConfigured && dbProbe.reachable && authConfigured;
  const aiCapability: 'AVAILABLE' | 'NOT_CONFIGURED' = aiConfigured ? 'AVAILABLE' : 'NOT_CONFIGURED';
  const status = !coreReady ? 'NOT_READY' : aiConfigured ? 'READY' : 'READY_NO_AI';

  return {
    status,
    storageMode: coreReady ? 'POSTGRESQL_AUTHORITATIVE' : 'BROWSER_LOCAL_ONLY',
    jobMode: coreReady ? 'SYNCHRONOUS_POSTGRESQL' : 'UNAVAILABLE',
    authMode: authConfigured ? 'FIREBASE_AUTH_VERIFIED' : 'UNCONFIGURED',
    aiProvider: 'openai',
    aiModel: getPrimaryOpenAiModel(),
    aiCapability,
    aiProviderConfigured: aiConfigured,
    databaseConfigured: dbConfigured,
    databaseReachable: dbProbe.reachable,
    databaseLatencyMs: dbProbe.latencyMs,
    authConfigured,
    coreReady,
    // Readiness reflects core platform dependencies (PostgreSQL + Auth); AI is optional.
    productionReady: coreReady,
    productionBlockers: coreBlockers,
    optionalNotices,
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
    healthStatus: state.coreReady ? 'ok' : 'degraded',
    version: '2.2.0',
    uptimeSeconds: Math.floor(process.uptime()),
  });
});

healthRouter.get('/ready', async (_req, res) => {
  const state = await computeReadinessState();
  const httpStatus = state.coreReady ? 200 : 503;
  res.status(httpStatus).json(state);
});
