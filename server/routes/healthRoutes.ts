import { Router } from 'express';
import { isDatabaseConfigured, pool } from '../../src/db/index.ts';
import { adminAuth, firebaseProjectId } from '../../src/lib/firebase-admin.ts';
import { isOpenAiConfigured } from '../services/openaiService.ts';

export const healthRouter = Router();

const READINESS_CACHE_TTL_MS = 5_000;

interface DatabaseProbeResult {
  reachable: boolean;
  errorCode?: 'DB_UNCONFIGURED' | 'DB_TIMEOUT' | 'DB_UNREACHABLE';
}

interface ReadinessState {
  status: 'READY' | 'READY_NO_AI' | 'NOT_READY';
  storageMode: 'POSTGRESQL_AUTHORITATIVE' | 'BROWSER_LOCAL_ONLY';
  jobMode: 'SYNCHRONOUS_POSTGRESQL' | 'UNAVAILABLE';
  authMode: 'FIREBASE_AUTH_VERIFIED' | 'UNCONFIGURED';
  aiCapability: 'AVAILABLE' | 'NOT_CONFIGURED';
  aiProviderConfigured: boolean;
  databaseConfigured: boolean;
  databaseReachable: boolean;
  authConfigured: boolean;
  coreReady: boolean;
  productionReady: boolean;
  blockerCodes: string[];
  timestamp: string;
}

let cachedReadiness: { expiresAt: number; state: ReadinessState } | null = null;
let inFlightReadiness: Promise<ReadinessState> | null = null;

export function resetReadinessCacheForTests(): void {
  cachedReadiness = null;
  inFlightReadiness = null;
}

async function probeDatabaseConnectivity(timeoutMs = 5000): Promise<DatabaseProbeResult> {
  if (!isDatabaseConfigured()) {
    return { reachable: false, errorCode: 'DB_UNCONFIGURED' };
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
    return { reachable: true };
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
      errorCode: isTimeout ? 'DB_TIMEOUT' : 'DB_UNREACHABLE',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function computeFreshReadinessState(): Promise<ReadinessState> {
  const dbConfigured = isDatabaseConfigured();
  const dbProbe = await probeDatabaseConnectivity();
  const authConfigured = Boolean(
    adminAuth && firebaseProjectId && firebaseProjectId !== 'remixed-project-id'
  );
  const aiConfigured = isOpenAiConfigured();

  const blockerCodes: string[] = [];
  if (!dbConfigured) {
    blockerCodes.push('DB_UNCONFIGURED');
  } else if (!dbProbe.reachable) {
    blockerCodes.push(dbProbe.errorCode || 'DB_UNREACHABLE');
  }
  if (!authConfigured) {
    blockerCodes.push('AUTH_UNCONFIGURED');
  }

  const coreReady = dbConfigured && dbProbe.reachable && authConfigured;
  const aiCapability: 'AVAILABLE' | 'NOT_CONFIGURED' = aiConfigured ? 'AVAILABLE' : 'NOT_CONFIGURED';
  const status: ReadinessState['status'] = !coreReady
    ? 'NOT_READY'
    : aiConfigured
      ? 'READY'
      : 'READY_NO_AI';

  return {
    status,
    storageMode: coreReady ? 'POSTGRESQL_AUTHORITATIVE' : 'BROWSER_LOCAL_ONLY',
    jobMode: coreReady ? 'SYNCHRONOUS_POSTGRESQL' : 'UNAVAILABLE',
    authMode: authConfigured ? 'FIREBASE_AUTH_VERIFIED' : 'UNCONFIGURED',
    aiCapability,
    aiProviderConfigured: aiConfigured,
    databaseConfigured: dbConfigured,
    databaseReachable: dbProbe.reachable,
    authConfigured,
    coreReady,
    // Readiness reflects core platform dependencies (PostgreSQL + Auth); AI is optional.
    productionReady: coreReady,
    blockerCodes,
    timestamp: new Date().toISOString(),
  };
}

export async function computeReadinessState(): Promise<ReadinessState> {
  const now = Date.now();
  if (cachedReadiness && cachedReadiness.expiresAt > now) {
    return cachedReadiness.state;
  }
  if (!inFlightReadiness) {
    inFlightReadiness = computeFreshReadinessState()
      .then((state) => {
        cachedReadiness = {
          state,
          expiresAt: Date.now() + READINESS_CACHE_TTL_MS,
        };
        return state;
      })
      .finally(() => {
        inFlightReadiness = null;
      });
  }
  return inFlightReadiness;
}

healthRouter.get('/live', (_req, res) => {
  res.status(200).send('LIVE');
});

healthRouter.get('/health', async (_req, res) => {
  const state = await computeReadinessState();
  res.json({
    status: state.status,
    healthStatus: state.coreReady ? 'ok' : 'degraded',
    coreReady: state.coreReady,
    productionReady: state.productionReady,
    aiCapability: state.aiCapability,
    timestamp: state.timestamp,
  });
});

healthRouter.get('/ready', async (_req, res) => {
  const state = await computeReadinessState();
  const httpStatus = state.coreReady ? 200 : 503;
  res.status(httpStatus).json(state);
});
