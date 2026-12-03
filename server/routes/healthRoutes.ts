import { Router } from 'express';
import { isDatabaseConfigured } from '../../src/db/index.ts';
import { firebaseProjectId } from '../../src/lib/firebase-admin.ts';
import { getPrimaryOpenAiModel, isOpenAiConfigured } from '../services/openaiService.ts';

export const healthRouter = Router();

export function computeReadinessState() {
  const dbConfigured = isDatabaseConfigured();
  const authConfigured = Boolean(firebaseProjectId && firebaseProjectId !== 'remixed-project-id');
  const aiConfigured = isOpenAiConfigured();

  const productionBlockers: string[] = [];
  if (!dbConfigured) {
    productionBlockers.push('PostgreSQL environment (SQL_HOST, SQL_USER, SQL_DB_NAME) is not configured.');
  }
  if (!authConfigured) {
    productionBlockers.push('Firebase Authentication project is not configured.');
  }
  if (!aiConfigured) {
    productionBlockers.push('OPENAI_API_KEY is not configured; live AI synthesis is unavailable.');
  }

  const productionReady = productionBlockers.length === 0;
  const status = !dbConfigured || !authConfigured ? 'NOT_READY' : aiConfigured ? 'READY' : 'DEGRADED';

  return {
    status,
    storageMode: dbConfigured ? 'POSTGRESQL_AUTHORITATIVE' : 'BROWSER_LOCAL_ONLY',
    jobMode: dbConfigured ? 'POSTGRESQL_JOB_TABLE' : 'UNAVAILABLE',
    authMode: authConfigured ? 'FIREBASE_AUTH_VERIFIED' : 'UNCONFIGURED',
    aiProvider: 'openai',
    aiModel: getPrimaryOpenAiModel(),
    aiProviderConfigured: aiConfigured,
    databaseConfigured: dbConfigured,
    authConfigured,
    productionReady,
    productionBlockers,
    timestamp: new Date().toISOString(),
  };
}

healthRouter.get('/live', (_req, res) => {
  res.status(200).send('LIVE');
});

healthRouter.get('/health', (_req, res) => {
  const state = computeReadinessState();
  res.json({
    ...state,
    healthStatus: state.status === 'NOT_READY' ? 'degraded' : 'ok',
    version: '2.0.0',
    uptimeSeconds: Math.floor(process.uptime()),
  });
});

healthRouter.get('/ready', (_req, res) => {
  const state = computeReadinessState();
  const httpStatus = state.productionReady ? 200 : 503;
  res.status(httpStatus).json(state);
});
