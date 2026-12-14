/**
 * AURA API Security, Isolation, DLP, Connector SSRF, Readiness & Transactional DB Test Suite
 */

import http from 'http';
import crypto from 'crypto';
import { EventEmitter } from 'events';
import { eq } from 'drizzle-orm';
import { Pool } from 'pg';
import { createApp } from '../server.ts';
import { extractRequestedWorkspaceId, hasMinimumRole, type AuthRequest } from '../server/middleware/auth.ts';
import {
  AiUsageLedgerError,
  checkWorkspaceAiBudget,
  enforceAiUsageBudget,
  estimateAiRequestReservedTokens,
  limitAiTraffic,
  limitConnectorProbeTraffic,
  limitPreAuthIpTraffic,
  getAiTrafficStats,
  getAiWindowCountForKey,
  reconcileWorkspaceAiUsage,
  recordWorkspaceAiUsage,
  releaseWorkspaceAiReservation,
  reserveWorkspaceAiBudget,
  resetAiTrafficForTests,
  type AiBudgetAwareRequest,
} from '../server/middleware/rateLimit.ts';
import { MANDATORY_AUDIT_ACTIONS, recordServerAuditLog } from '../server/services/auditService.ts';
import { inspectAndRedactAiPayload } from '../server/services/dlpService.ts';
import { resolveOpenAiTimeoutMs } from '../server/services/openaiService.ts';
import {
  createWorkspaceInvitation,
  generateSecureInvitationToken,
  hashInvitationToken,
  redeemWorkspaceInvitation,
  selectHigherWorkspaceRole,
} from '../server/services/invitationService.ts';
import {
  isPrivateOrBlockedIp,
  probeConnector,
  validateSafeExternalHost,
} from '../server/services/connectorProbeService.ts';
import { aiRouter, validateGeneratedCode } from '../server/routes/aiRoutes.ts';
import {
  cleanupAbandonedUploads,
  CrossTenantWriteConflictError,
  finalizeDatasetUploadLocked,
  OptimisticLockConflictError,
  parsePagination,
  patchWorkspaceDashboardAtomic,
  resolveMaxInMemoryDatasetBytes,
  resolveMaxWorkspaceStorageBytes,
  saveDatasetChunkLocked,
  upsertWorkspaceDashboardAtomic,
  upsertWorkspaceDatasetAtomic,
  WorkspaceQuotaExceededError,
} from '../server/routes/workspaceRoutes.ts';
import { scanPii, maskPiiValue } from '../src/lib/piiDetector.ts';
import { computeDataDrift, createBaselineSnapshot } from '../src/lib/connectorEngine.ts';
import {
  chunkRowsByUtf8Bytes,
  computeSha256Hex,
  measureUtf8Bytes,
} from '../src/lib/storageEngine.ts';
import {
  buildNormalizedPersistedDataset,
  deserializeDatasetFromServer,
  isRestorableDataset,
  MAX_DATASET_BYTE_SIZE,
  MAX_DATASET_ROW_COUNT,
  saveDatasetRequestSchema,
  serializeDatasetForServer,
} from '../src/lib/datasetPersistence.ts';
import { calculateDataTrustScore } from '../src/lib/autonomousOrchestrator.ts';
import { evaluateProductionQualityGate } from '../src/lib/productionQualityGate.ts';
import {
  assertProductionDatabaseSecurity,
  db,
  ensureRlsRoleMembershipForUser,
  isDatabaseConfigured,
  parseSqlPort,
  parseSqlSsl,
  pool,
  TENANT_RLS_TABLES,
  verifyDatabaseRlsEnforcement,
  verifyStartupDatabaseRls,
  withTenantTransaction,
} from '../src/db/index.ts';
import {
  auditLogs,
  dashboards,
  dashboardVersions,
  datasets,
  datasetChunks,
  invitations,
  savedInsights,
  users,
  workspaceMembers,
} from '../src/db/schema.ts';
import { computePersonalWorkspaceId, getOrCreateUser } from '../src/db/users.ts';
import { scanTextForSecrets } from '../scripts/checkSecrets.mjs';
import type { ColumnProfile, DatasetState } from '../src/types.ts';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, name: string, details?: string) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✓ [PASS] ${name}`);
  } else {
    failedTests++;
    console.error(`  ✗ [FAIL] ${name}`);
    if (details) console.error(`    Details: ${details}`);
  }
}

function buildMinimalDatasetFixture(): DatasetState {
  const profiles: ColumnProfile[] = [
    {
      name: 'order_date',
      originalType: 'date',
      inferredType: 'date',
      nullCount: 0,
      nullPercentage: 0,
      uniqueCount: 3,
      cardinality: 'LOW',
      sampleValues: ['2026-01-01', '2026-02-01', '2026-03-01'],
      stats: {},
      semanticCategory: 'DATE',
      isPrimaryKeyCandidate: false,
      qualityIssues: [],
    },
    {
      name: 'region',
      originalType: 'string',
      inferredType: 'string',
      nullCount: 0,
      nullPercentage: 0,
      uniqueCount: 2,
      cardinality: 'LOW',
      sampleValues: ['North', 'South'],
      stats: {},
      semanticCategory: 'LOCATION',
      isPrimaryKeyCandidate: false,
      qualityIssues: [],
    },
    {
      name: 'revenue',
      originalType: 'number',
      inferredType: 'number',
      nullCount: 0,
      nullPercentage: 0,
      uniqueCount: 3,
      cardinality: 'LOW',
      sampleValues: [100, 150, 200],
      stats: { min: 100, max: 200, mean: 150, sum: 450 },
      semanticCategory: 'MEASURE',
      isPrimaryKeyCandidate: false,
      qualityIssues: [],
    },
  ];
  const rows = [
    { order_date: '2026-01-01', region: 'North', revenue: 100 },
    { order_date: '2026-02-01', region: 'South', revenue: 150 },
    { order_date: '2026-03-01', region: 'North', revenue: 200 },
  ];
  return {
    id: 'ds-fixture-1',
    filename: 'fixture_sales.csv',
    fileType: 'CSV',
    sheetNames: ['Sheet1'],
    activeSheet: 'Sheet1',
    rawRows: rows,
    cleanedRows: rows,
    columnProfiles: profiles,
    qualityReport: {
      rowCount: 3,
      columnCount: 3,
      duplicateRowCount: 0,
      duplicateIdsCount: 0,
      overallNullPct: 0,
      criticalIssues: 0,
      warnings: 0,
      healthScore: 'EXCELLENT',
    },
    qualityIssues: [],
    transformationLog: [],
    model: {
      factTable: { name: 'Fact_Sales', grain: 'Order row', measures: ['revenue'], keys: [] },
      dimensionTables: [{ name: 'Dim_Region', key: 'region', attributes: ['region'], recordsCount: 2 }],
      relationships: [],
      dateHierarchy: [],
    },
    kpis: [],
    semanticMetrics: [],
    dataContracts: [],
    piiFindings: [],
    testSuiteResults: [],
    systemAuditLogs: [],
    domain: {
      inferredDomain: 'Sales',
      confidence: 0.9,
      justification: 'Revenue measure detected',
      suggestedKpis: ['Total Revenue'],
    },
    anomalies: [],
    assumptions: [],
    briefing: null,
  };
}

async function runTests() {
  console.log('\n==========================================================');
  console.log('  AURA SECURITY, ISOLATION, DLP & READINESS TEST SUITE');
  console.log('==========================================================\n');

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // -----------------------------------------------------------------------
    // SUITE 1: Health, Readiness & Request ID Consistency
    // -----------------------------------------------------------------------
    console.log('▶ SUITE 1: Health, Readiness & Request ID Consistency');
    const healthRes = await fetch(`${baseUrl}/api/health`);
    const healthBody: any = await healthRes.json();
    const readyRes = await fetch(`${baseUrl}/api/ready`, {
      headers: { 'X-Request-Id': 'audit-probe-123456' },
    });
    const readyBody: any = await readyRes.json();

    assert(healthRes.status === 200, 'GET /api/health returns 200 OK');
    assert(
      Boolean(healthRes.headers.get('x-request-id')),
      'GET /api/health sets X-Request-Id response header'
    );
    assert(
      readyRes.headers.get('x-request-id') === 'audit-probe-123456',
      'Server echoes valid inbound X-Request-Id header'
    );
    assert(
      healthBody.coreReady === readyBody.coreReady &&
        healthBody.productionReady === readyBody.coreReady,
      '/api/health and /api/ready align productionReady strictly with coreReady (AI optional)',
      `health.coreReady=${healthBody.coreReady}, ready.coreReady=${readyBody.coreReady}`
    );
    assert(
      readyBody.aiCapability === 'AVAILABLE' || readyBody.aiCapability === 'NOT_CONFIGURED',
      '/api/ready explicitly separates optional aiCapability',
      `aiCapability=${readyBody.aiCapability}`
    );
    assert(
      readyBody.coreReady ? readyRes.status === 200 : readyRes.status === 503,
      '/api/ready HTTP status code matches coreReady state',
      `status=${readyRes.status}, coreReady=${readyBody.coreReady}`
    );
    assert(
      typeof readyBody.databaseReachable === 'boolean' &&
        typeof readyBody.coreReady === 'boolean' &&
        typeof readyBody.rlsEnforced === 'boolean',
      '/api/ready reports live databaseReachable, rlsEnforced, and coreReady booleans'
    );
    const analyzeReserve = estimateAiRequestReservedTokens({
      path: '/analyze',
      originalUrl: '/api/analyze',
      body: { filename: 'small.csv' },
    });
    const dashboardLargeReserve = estimateAiRequestReservedTokens({
      path: '/ai/dashboards/generate',
      originalUrl: '/api/ai/dashboards/generate',
      body: { prompt: 'x'.repeat(3000) },
    });
    assert(
      analyzeReserve >= 1_500 && dashboardLargeReserve > analyzeReserve + 1_000,
      'estimateAiRequestReservedTokens computes conservative non-zero token reservations scaled by route and payload size',
      `analyze=${analyzeReserve}, dashboardLarge=${dashboardLargeReserve}`
    );
    if (!isDatabaseConfigured()) {
      const startupNoDb = await verifyStartupDatabaseRls();
      assert(
        startupNoDb.checked === false && startupNoDb.reachable === false && startupNoDb.enforced === false,
        'verifyStartupDatabaseRls returns cleanly when PostgreSQL is unconfigured'
      );
    }
    assert(
      !('aiModel' in healthBody) && !('aiModel' in readyBody) && !('productionBlockers' in readyBody),
      '/api/health and /api/ready omit internal model names and verbose diagnostic blocker prose'
    );
    assert(
      Boolean(healthRes.headers.get('content-security-policy')) &&
        Boolean(healthRes.headers.get('strict-transport-security')) &&
        healthRes.headers.get('x-content-type-options') === 'nosniff',
      'Helmet security headers (CSP, HSTS, X-Content-Type-Options) are present on responses'
    );

    // Unknown /api/* routes must return 404 (not 401 from unscoped AI middleware!)
    const unknownApiRes = await fetch(`${baseUrl}/api/non-existent-route-probe`);
    assert(
      unknownApiRes.status === 404,
      'Unknown /api/* route returns 404 instead of 401 (AI middleware is scoped to AI routes only)',
      `status=${unknownApiRes.status}`
    );

    // Workspace header extraction & UID hash collision resistance & DB SSL/port & OpenAI timeout
    const wsFromHeader = extractRequestedWorkspaceId({
      headers: { 'x-workspace-id': 'ws-shared-999' },
      params: {},
      query: {},
      body: {},
      authUser: { defaultWorkspaceId: 'ws-personal-1' },
    } as unknown as AuthRequest);
    assert(
      wsFromHeader === 'ws-shared-999',
      'extractRequestedWorkspaceId respects X-Workspace-Id header over defaultWorkspaceId'
    );
    assert(
      computePersonalWorkspaceId('sameprefix12_userA') !== computePersonalWorkspaceId('sameprefix12_userB'),
      'computePersonalWorkspaceId hashes full UID so shared 12-char prefixes never collide'
    );
    assert(
      parseSqlPort('5433') === 5433 &&
        parseSqlPort(undefined) === 5432 &&
        parseSqlSsl('true', 'true') !== false &&
        parseSqlSsl('false', undefined, { production: false }) === false,
      'PostgreSQL pool helpers parse custom SQL_PORT and SQL_SSL settings'
    );

    // Production PostgreSQL TLS fail-closed guarantees
    const prodDefaultSsl = parseSqlSsl(undefined, undefined, { production: true });
    assert(
      typeof prodDefaultSsl === 'object' && prodDefaultSsl !== null && prodDefaultSsl.rejectUnauthorized === true,
      'Production PostgreSQL TLS defaults to enabled with rejectUnauthorized=true'
    );
    let prodDisableThrew = false;
    try {
      parseSqlSsl('false', undefined, { production: true });
    } catch {
      prodDisableThrew = true;
    }
    let prodNoVerifyThrew = false;
    try {
      parseSqlSsl('true', 'false', { production: true });
    } catch {
      prodNoVerifyThrew = true;
    }
    let prodStartupGuardThrew = false;
    const prevHost = process.env.SQL_HOST;
    const prevUser = process.env.SQL_USER;
    const prevPass = process.env.SQL_PASSWORD;
    const prevDb = process.env.SQL_DB_NAME;
    process.env.SQL_HOST = 'db.example.internal';
    process.env.SQL_USER = 'aura';
    process.env.SQL_PASSWORD = 'pw';
    process.env.SQL_DB_NAME = 'aura_prod';
    try {
      assertProductionDatabaseSecurity({
        NODE_ENV: 'production',
        SQL_HOST: 'db.example.internal',
        SQL_USER: 'aura',
        SQL_PASSWORD: 'pw',
        SQL_DB_NAME: 'aura_prod',
        SQL_SSL: 'disable',
      });
    } catch {
      prodStartupGuardThrew = true;
    } finally {
      if (prevHost === undefined) delete process.env.SQL_HOST; else process.env.SQL_HOST = prevHost;
      if (prevUser === undefined) delete process.env.SQL_USER; else process.env.SQL_USER = prevUser;
      if (prevPass === undefined) delete process.env.SQL_PASSWORD; else process.env.SQL_PASSWORD = prevPass;
      if (prevDb === undefined) delete process.env.SQL_DB_NAME; else process.env.SQL_DB_NAME = prevDb;
    }
    let prodNoDbVarsGuardThrew = false;
    try {
      assertProductionDatabaseSecurity({
        NODE_ENV: 'production',
        SQL_SSL: 'disable',
      });
    } catch {
      prodNoDbVarsGuardThrew = true;
    }
    const prodCaSsl = parseSqlSsl('true', 'true', {
      production: true,
      rawCa: '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----',
    });
    assert(
      prodDisableThrew &&
        prodNoVerifyThrew &&
        prodStartupGuardThrew &&
        prodNoDbVarsGuardThrew &&
        typeof prodCaSsl === 'object' &&
        prodCaSsl !== null &&
        prodCaSsl.rejectUnauthorized === true &&
        typeof prodCaSsl.ca === 'string' &&
        prodCaSsl.ca.includes('BEGIN CERTIFICATE'),
      'Production PostgreSQL TLS validation fails closed (even without SQL_HOST/SQL_USER) and supports SQL_SSL_CA'
    );

    // Server workspace storage & in-memory dataset caps cannot be raised above hard ceilings via env vars
    const prevWsCap = process.env.MAX_WORKSPACE_STORAGE_BYTES;
    const prevMemCap = process.env.MAX_IN_MEMORY_DATASET_BYTES;
    process.env.MAX_WORKSPACE_STORAGE_BYTES = '999999999999';
    process.env.MAX_IN_MEMORY_DATASET_BYTES = '999999999';
    try {
      assert(
        resolveMaxWorkspaceStorageBytes() === 500_000_000 &&
          resolveMaxInMemoryDatasetBytes() === 25_000_000,
        'resolveMaxWorkspaceStorageBytes and resolveMaxInMemoryDatasetBytes clamp env overrides to 500 MB and 25 MB ceilings'
      );
    } finally {
      if (prevWsCap === undefined) delete process.env.MAX_WORKSPACE_STORAGE_BYTES;
      else process.env.MAX_WORKSPACE_STORAGE_BYTES = prevWsCap;
      if (prevMemCap === undefined) delete process.env.MAX_IN_MEMORY_DATASET_BYTES;
      else process.env.MAX_IN_MEMORY_DATASET_BYTES = prevMemCap;
    }

    assert(
      resolveOpenAiTimeoutMs() >= 30_000,
      'OpenAI client timeout is raised to >= 30 seconds for complex dashboard generation'
    );
    assert(
      parsePagination({ limit: '500', offset: '-5' }, 50, 100).limit === 100 &&
        parsePagination({ limit: '500', offset: '-5' }, 50, 100).offset === 0,
      'parsePagination clamps limit and rejects negative offsets safely'
    );

    // Pre-authentication IP rate limiter blocks unauthenticated / forged-token floods before requireAuth
    resetAiTrafficForTests();
    const prevIpLimit = process.env.RATE_LIMIT_IP_PER_MINUTE;
    process.env.RATE_LIMIT_IP_PER_MINUTE = '3';
    let preAuth429Seen = false;
    let preAuthCode = '';
    try {
      for (let i = 0; i < 4; i++) {
        let statusSent = 200;
        let payloadSent: any = null;
        const fakeReq = {
          headers: {},
          ip: '198.51.100.77',
          socket: { remoteAddress: '198.51.100.77' },
        } as unknown as AuthRequest;
        const fakeRes = {
          setHeader() {},
          status(code: number) {
            statusSent = code;
            return this;
          },
          json(body: any) {
            payloadSent = body;
          },
        } as any;
        await limitPreAuthIpTraffic(fakeReq, fakeRes, () => {});
        if (statusSent === 429) {
          preAuth429Seen = true;
          preAuthCode = payloadSent?.code || '';
        }
      }
    } finally {
      if (prevIpLimit === undefined) delete process.env.RATE_LIMIT_IP_PER_MINUTE;
      else process.env.RATE_LIMIT_IP_PER_MINUTE = prevIpLimit;
      resetAiTrafficForTests();
    }
    assert(
      preAuth429Seen && preAuthCode === 'IP_RATE_LIMIT_EXCEEDED',
      'limitPreAuthIpTraffic blocks repeated pre-auth request floods with HTTP 429 IP_RATE_LIMIT_EXCEEDED'
    );

    // Connector probe rate limiter blocks >10 probes/min to prevent TCP port-scanning abuse
    resetAiTrafficForTests();
    let probe429Seen = false;
    for (let i = 0; i < 12; i++) {
      let statusSent = 200;
      const fakeReq = {
        headers: {},
        ip: '127.0.0.1',
        socket: { remoteAddress: '127.0.0.1' },
        authUser: { uid: 'probe-rate-test-uid' },
      } as unknown as AuthRequest;
      const fakeRes = {
        setHeader() {},
        status(code: number) {
          statusSent = code;
          return this;
        },
        json() {},
      } as any;
      limitConnectorProbeTraffic(fakeReq, fakeRes, () => {});
      if (statusSent === 429) probe429Seen = true;
    }
    assert(probe429Seen, 'limitConnectorProbeTraffic blocks excessive connector probes with HTTP 429');
    resetAiTrafficForTests();

    // -----------------------------------------------------------------------
    // SUITE 2: Authentication Enforcement & Anti-Header-Spoofing
    // -----------------------------------------------------------------------
    console.log('\n▶ SUITE 2: Auth Enforcement & Anti-Header-Spoofing');
    const protectedEndpoints: { method: string; path: string; body?: unknown }[] = [
      { method: 'GET', path: '/api/v1/auth/me' },
      { method: 'GET', path: '/api/v1/workspaces' },
      { method: 'POST', path: '/api/v1/workspaces', body: { name: 'Spoofed WS' } },
      { method: 'GET', path: '/api/v1/datasets' },
      { method: 'POST', path: '/api/v1/datasets', body: { filename: 'spoof.csv' } },
      { method: 'POST', path: '/api/v1/datasets/ds-test/chunks', body: { chunkIndex: 0, rows: [] } },
      { method: 'POST', path: '/api/v1/datasets/ds-test/finalize', body: {} },
      { method: 'GET', path: '/api/v1/dashboards' },
      { method: 'POST', path: '/api/v1/dashboards', body: { id: 'd1', name: 'Test', datasetKey: 'a.csv', definitionJson: {} } },
      { method: 'PATCH', path: '/api/v1/dashboards/d1', body: { name: 'Renamed', expectedVersion: 1 } },
      { method: 'DELETE', path: '/api/v1/dashboards/d1' },
      { method: 'GET', path: '/api/v1/dashboards/d1/versions' },
      { method: 'POST', path: '/api/v1/dashboards/d1/versions', body: { comment: 'Snapshot v2' } },
      { method: 'POST', path: '/api/ai/dashboards/generate', body: { preset: 'EXECUTIVE_BENTO' } },
      { method: 'POST', path: '/api/ai/dashboards/refine', body: { instruction: 'Add breakdown' } },
      { method: 'GET', path: '/api/v1/jobs' },
      { method: 'POST', path: '/api/v1/jobs', body: { jobType: 'DATASET_AUDIT' } },
      { method: 'GET', path: '/api/v1/invitations' },
      { method: 'POST', path: '/api/v1/invitations', body: { email: 'a@b.com', role: 'Admin' } },
      { method: 'GET', path: '/api/v1/connectors' },
      { method: 'GET', path: '/api/v1/baselines' },
      { method: 'GET', path: '/api/v1/saved-insights' },
      { method: 'POST', path: '/api/v1/saved-insights', body: { title: 'Pinned KPI' } },
      { method: 'GET', path: '/api/v1/audit-logs' },
      { method: 'POST', path: '/api/analyze', body: { datasetSummary: { filename: 'a.csv' } } },
      { method: 'POST', path: '/api/ask', body: { question: 'Total revenue?', context: {} } },
      { method: 'POST', path: '/api/dax-sql', body: { metricName: 'Revenue', tableName: 'Fact_Sales' } },
    ];

    for (const ep of protectedEndpoints) {
      const resp = await fetch(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: {
          'Content-Type': 'application/json',
          'x-aura-session-id': 'attacker-spoofed-tenant-123',
        },
        body: ep.body ? JSON.stringify(ep.body) : undefined,
      });
      assert(
        resp.status === 401,
        `${ep.method} ${ep.path} rejects unauthenticated / spoofed x-aura-session-id with 401`,
        `received HTTP ${resp.status}`
      );
    }

    const badTokenRes = await fetch(`${baseUrl}/api/v1/datasets`, {
      headers: { Authorization: 'Bearer fake.invalid.jwt-token' },
    });
    const expectedBadTokenStatus = readyBody.authConfigured ? 401 : 503;
    assert(
      badTokenRes.status === expectedBadTokenStatus,
      `GET /api/v1/datasets classifies forged token vs unconfigured auth (${expectedBadTokenStatus})`,
      `received HTTP ${badTokenRes.status}, authConfigured=${readyBody.authConfigured}`
    );

    // -----------------------------------------------------------------------
    // SUITE 3: RBAC Hierarchy Enforcement
    // -----------------------------------------------------------------------
    console.log('\n▶ SUITE 3: RBAC Hierarchy');
    assert(!hasMinimumRole('Viewer', 'Analyst'), 'Viewer cannot perform Analyst actions');
    assert(hasMinimumRole('Analyst', 'Analyst'), 'Analyst can perform Analyst actions');
    assert(!hasMinimumRole('Analyst', 'Admin'), 'Analyst cannot perform Admin actions');
    assert(hasMinimumRole('Admin', 'Editor'), 'Admin satisfies Editor requirement');
    assert(hasMinimumRole('Owner', 'Admin'), 'Owner satisfies Admin requirement');

    // -----------------------------------------------------------------------
    // SUITE 4: Server-Side DLP Redaction Before AI Calls
    // -----------------------------------------------------------------------
    console.log('\n▶ SUITE 4: Server-Side DLP Payload Redaction');
    const dlpResult = inspectAndRedactAiPayload({
      question: 'Analyze orders for alice.smith@acme.com with SSN 123-45-6789 and card 4111-2222-3333-4444 or phone 415-555-9876',
      note: 'Secret sk-proj-abcdefghijklmnopqrstuvwxyz123456',
      numericCard: 4532015112830366,
      revenueFigure: 1234567890,
      orderId: 98765432109876,
    });
    const serializedDlp = JSON.stringify(dlpResult.sanitized);
    assert(dlpResult.report.redactedCount >= 5, 'DLP redacts multiple PII/secret patterns including numeric Luhn cards', `count=${dlpResult.report.redactedCount}`);
    assert(!serializedDlp.includes('alice.smith@acme.com') && !serializedDlp.includes('acme.com'), 'Email address AND domain are masked before AI egress');
    assert(!serializedDlp.includes('123-45-6789'), 'Raw SSN removed before AI egress');
    assert(!serializedDlp.includes('4111-2222-3333-4444'), 'Formatted credit card removed before AI egress');
    assert(!serializedDlp.includes('4532015112830366'), 'Numeric JSON Luhn-valid credit card removed before AI egress');
    assert(dlpResult.sanitized.revenueFigure === 1234567890 && dlpResult.sanitized.orderId === 98765432109876, 'Ordinary 10-digit revenue figures and non-Luhn IDs are NOT corrupted by DLP');
    const leakedSecretPrefix = 'sk-proj-' + 'abcdefghijklmnopqrstuvwxyz';
    assert(!serializedDlp.includes(leakedSecretPrefix), 'API secret removed before AI egress');

    // -----------------------------------------------------------------------
    // SUITE 5: Client PII Scanner Sample Masking
    // -----------------------------------------------------------------------
    console.log('\n▶ SUITE 5: PII Detector Sample Masking');
    const sampleProfiles: ColumnProfile[] = [
      {
        name: 'customer_email',
        originalType: 'string',
        inferredType: 'string',
        nullCount: 0,
        nullPercentage: 0,
        uniqueCount: 2,
        cardinality: 'LOW',
        sampleValues: [],
        stats: {},
        semanticCategory: 'CUSTOMER',
        isPrimaryKeyCandidate: false,
        qualityIssues: [],
      },
      {
        name: 'ssn',
        originalType: 'string',
        inferredType: 'string',
        nullCount: 0,
        nullPercentage: 0,
        uniqueCount: 2,
        cardinality: 'LOW',
        sampleValues: [],
        stats: {},
        semanticCategory: 'ID',
        isPrimaryKeyCandidate: false,
        qualityIssues: [],
      },
    ];
    const piiFindings = scanPii(sampleProfiles, [
      { customer_email: 'ceo.private@company.io', ssn: '987-65-4321' },
      { customer_email: 'cfo.private@company.io', ssn: '123-45-6789' },
    ]);
    const findingsText = JSON.stringify(piiFindings);
    assert(piiFindings.length === 2, 'Detects both email and SSN PII columns');
    assert(!findingsText.includes('ceo.private@company.io'), 'Raw email is NOT stored in sampleDetected');
    assert(!findingsText.includes('987-65-4321'), 'Raw SSN is NOT stored in sampleDetected');
    assert(maskPiiValue('123-45-6789', 'GOV_ID') === '***-**-6789', 'maskPiiValue preserves only last 4 digits for GOV_ID');

    // -----------------------------------------------------------------------
    // SUITE 6: Cryptographic Invitation Token Entropy & Hashing
    // -----------------------------------------------------------------------
    console.log('\n▶ SUITE 6: Cryptographic Invitation Tokens');
    const tok1 = generateSecureInvitationToken();
    const tok2 = generateSecureInvitationToken();
    assert(tok1.rawToken.length >= 43, 'Invitation token has >= 256-bit base64url length', `len=${tok1.rawToken.length}`);
    assert(tok1.rawToken !== tok2.rawToken, 'Consecutive invitation tokens are distinct');
    const hash1 = hashInvitationToken(tok1.rawToken);
    assert(
      hash1.length === 64 && hash1 === tok1.tokenHash && hash1 === hashInvitationToken(tok1.rawToken),
      'SHA-256 token hashing is deterministic (64 hex chars)'
    );
    assert(hash1 !== tok1.rawToken, 'Stored token hash never equals raw token');

    // -----------------------------------------------------------------------
    // SUITE 7: Hardened Connector SSRF (IPv4/IPv6/Mapped/Mixed-DNS/Redirects)
    // -----------------------------------------------------------------------
    console.log('\n▶ SUITE 7: Hardened Connector SSRF & Adapter Honesty');
    assert(isPrivateOrBlockedIp('127.0.0.1'), 'Blocks IPv4 loopback 127.0.0.1');
    assert(isPrivateOrBlockedIp('169.254.169.254'), 'Blocks cloud metadata IP 169.254.169.254');
    assert(isPrivateOrBlockedIp('10.0.0.8'), 'Blocks RFC1918 10.0.0.0/8');
    assert(isPrivateOrBlockedIp('192.168.1.10'), 'Blocks RFC1918 192.168.0.0/16');
    assert(isPrivateOrBlockedIp('100.64.0.1'), 'Blocks CGNAT 100.64.0.0/10');
    assert(isPrivateOrBlockedIp('224.0.0.1'), 'Blocks IPv4 multicast 224.0.0.0/4');
    assert(isPrivateOrBlockedIp('::1'), 'Blocks IPv6 loopback ::1');
    assert(isPrivateOrBlockedIp('fe80::1'), 'Blocks IPv6 link-local fe80::1');
    assert(isPrivateOrBlockedIp('fc00::1'), 'Blocks IPv6 ULA fc00::1');
    assert(isPrivateOrBlockedIp('ff02::1'), 'Blocks IPv6 multicast ff02::1');
    assert(isPrivateOrBlockedIp('::ffff:169.254.169.254'), 'Blocks IPv4-mapped metadata IPv6');
    assert(isPrivateOrBlockedIp('::ffff:7f00:1'), 'Blocks hex-form IPv4-mapped loopback IPv6');
    assert(isPrivateOrBlockedIp('64:ff9b::127.0.0.1'), 'Blocks NAT64 loopback IPv6');
    assert(!isPrivateOrBlockedIp('8.8.8.8'), 'Allows public IPv4 8.8.8.8');
    assert(!isPrivateOrBlockedIp('2606:4700:4700::1111'), 'Allows public IPv6 2606:4700:4700::1111');

    // Mixed DNS record rejection (one public + one private IP -> must reject!)
    const mixedDns = await validateSafeExternalHost('mixed.example.test', async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.5', family: 4 },
    ]);
    assert(!mixedDns.ok, 'Mixed public+private DNS response is rejected');

    // Clean external DNS returns pinned IP
    const cleanDns = await validateSafeExternalHost('api.example.test', async () => [
      { address: '93.184.216.34', family: 4 },
    ]);
    assert(
      cleanDns.ok && cleanDns.resolvedIp === '93.184.216.34' && cleanDns.family === 4,
      'Valid external host returns pinned resolved IPv4 address'
    );

    // Redirect rejection on HTTPS probe
    const redirectProbe = await probeConnector(
      { type: 'REST_API', endpointUrl: 'https://api.example.test/v1/data' },
      {
        lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
        httpsProbeFn: async () => ({ statusCode: 302 }),
      }
    );
    assert(
      redirectProbe.status === 'FAILED' && redirectProbe.message.toLowerCase().includes('redirect'),
      'REST_API probe blocks HTTP 3xx redirects to defeat redirect SSRF'
    );

    // 200 OK HTTPS probe reports honest NETWORK_REACHABLE (never CONNECTED_VERIFIED)
    let observedPinnedIp = '';
    const okProbe = await probeConnector(
      { type: 'REST_API', endpointUrl: 'https://api.example.test/v1/health' },
      {
        lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
        httpsProbeFn: async (params) => {
          observedPinnedIp = params.resolvedIp;
          return { statusCode: 200 };
        },
      }
    );
    assert(
      okProbe.status === 'NETWORK_REACHABLE' && observedPinnedIp === '93.184.216.34',
      'Successful HTTPS probe pins resolved IP and reports honest NETWORK_REACHABLE status'
    );

    const mysqlProbe = await probeConnector({ type: 'MYSQL', host: 'example.com', port: 3306 });
    assert(mysqlProbe.status === 'NOT_IMPLEMENTED', 'Unsupported MYSQL adapter returns NOT_IMPLEMENTED');

    const ssrfProbe = await probeConnector({
      type: 'REST_API',
      endpointUrl: 'https://169.254.169.254/latest/meta-data/',
    });
    assert(ssrfProbe.status === 'FAILED', 'REST_API probe blocks cloud metadata SSRF URL');

    const localhostPgProbe = await probeConnector({
      type: 'POSTGRESQL',
      host: 'localhost',
      port: 5432,
    });
    assert(localhostPgProbe.status === 'FAILED', 'POSTGRESQL probe blocks localhost SSRF host');

    const trailingDotChecks = await Promise.all([
      validateSafeExternalHost('metadata.google.internal.'),
      validateSafeExternalHost('sub.localhost.'),
      validateSafeExternalHost('db.local.'),
      validateSafeExternalHost('service.internal.'),
    ]);
    assert(
      trailingDotChecks.every((res) => !res.ok),
      'validateSafeExternalHost blocks trailing-dot internal, local, and localhost hostnames'
    );

    // -----------------------------------------------------------------------
    // SUITE 8: Dialect-Aware SQL & DAX Validation
    // -----------------------------------------------------------------------
    console.log('\n▶ SUITE 8: Dialect-Aware SQL & DAX Validation');
    const mysqlWarn = validateGeneratedCode({
      sql: "SELECT DATE_TRUNC('month', order_date) FROM fact_sales",
      dax: "Total = SUM('Fact_Sales'[revenue])",
      sqlDialect: 'mysql',
      knownColumns: ['order_date', 'revenue'],
    });
    assert(mysqlWarn.some((w) => w.includes('MySQL')), 'Flags DATE_TRUNC incompatibility on MySQL');

    const daxWarn = validateGeneratedCode({
      sql: 'DROP TABLE fact_sales;',
      dax: "Bad = SUM('Fact_Sales'[nonexistent_profit])",
      sqlDialect: 'postgresql',
      knownColumns: ['revenue', 'order_date'],
    });
    assert(daxWarn.some((w) => w.includes('write/DDL')), 'Flags destructive DDL keyword in generated SQL');
    assert(daxWarn.some((w) => w.includes('nonexistent_profit')), 'Flags unknown column referenced in DAX');

    // -----------------------------------------------------------------------
    // SUITE 9: Real Historical Baseline Drift Engine
    // -----------------------------------------------------------------------
    console.log('\n▶ SUITE 9: Historical Baseline Data Drift');
    const baseProfiles: ColumnProfile[] = [
      {
        name: 'revenue',
        originalType: 'number',
        inferredType: 'number',
        nullCount: 0,
        nullPercentage: 1.0,
        uniqueCount: 100,
        cardinality: 'HIGH',
        sampleValues: [],
        stats: {},
        semanticCategory: 'MEASURE',
        isPrimaryKeyCandidate: false,
        qualityIssues: [],
      },
      {
        name: 'region',
        originalType: 'string',
        inferredType: 'string',
        nullCount: 0,
        nullPercentage: 0,
        uniqueCount: 4,
        cardinality: 'LOW',
        sampleValues: [],
        stats: {},
        semanticCategory: 'LOCATION',
        isPrimaryKeyCandidate: false,
        qualityIssues: [],
      },
    ];

    const driftNoBaseline = computeDataDrift(
      [{ ...baseProfiles[0], nullPercentage: 12 }],
      100,
      0,
      0,
      null
    );
    assert(
      driftNoBaseline.baselineSource === 'NONE' &&
        !JSON.stringify(driftNoBaseline).includes('0.5% historical nulls'),
      'Does not fabricate 0.5% historical baseline when no snapshot exists'
    );

    const captured = createBaselineSnapshot('sales.csv', baseProfiles, 1000, 0, 0, 'POSTGRESQL');
    const driftWithBaseline = computeDataDrift(
      [
        { ...baseProfiles[0], nullPercentage: 18.0 },
        { ...baseProfiles[1], name: 'country', uniqueCount: 12 },
      ],
      600,
      0,
      0,
      captured
    );
    assert(driftWithBaseline.baselineSource === 'POSTGRESQL', 'Reports real PostgreSQL baseline provenance');
    assert(
      driftWithBaseline.items.some((i) => i.driftType === 'NULL_RATE_SURGE' && i.column === 'revenue'),
      'Detects real null-rate surge against captured baseline'
    );
    assert(
      driftWithBaseline.items.some((i) => i.driftType === 'SCHEMA_DROPPED' && i.column === 'region'),
      'Detects dropped column against captured baseline'
    );
    assert(
      driftWithBaseline.items.some((i) => i.driftType === 'SCHEMA_ADDED' && i.column === 'country'),
      'Detects added column against captured baseline'
    );
    assert(
      driftWithBaseline.items.some((i) => i.driftType === 'VOLUME_DROP'),
      'Detects 40% row-volume drop against captured baseline'
    );

    // -----------------------------------------------------------------------
    // SUITE 10: Secret Scanner Positive & Negative Checks
    // -----------------------------------------------------------------------
    console.log('\n▶ SUITE 10: Secret Scanner Positive & Negative Checks');
    const syntheticGoogleKey = 'AIzaSy' + 'A1B2C3D4E5F6G7H8I9J0K1L2M3N4O5P6Q';
    const syntheticPem = '-----BEGIN ' + 'PRIVATE KEY-----\nMIIEvAIBADAN';
    const syntheticPgUrl = 'postgres' + '://admin:supersecret@db.example.com:5432/prod';
    const posGoogle = scanTextForSecrets(syntheticGoogleKey, 'synthetic.ts');
    const posPem = scanTextForSecrets(syntheticPem, 'synthetic.pem');
    const posPg = scanTextForSecrets(syntheticPgUrl, 'synthetic.env');
    const negClean = scanTextForSecrets('const greeting = "hello world";\nconst model = "gpt-4o-mini";', 'clean.ts');

    assert(posGoogle.length === 1 && posGoogle[0].rule === 'Google API key', 'Secret scanner detects Google API key');
    assert(posPem.length === 1 && posPem[0].rule === 'Private key PEM', 'Secret scanner detects PEM private key');
    assert(
      posPg.length === 1 && posPg[0].rule === 'Credential-bearing PostgreSQL URL',
      'Secret scanner detects credentialed PostgreSQL URL'
    );
    assert(negClean.length === 0, 'Secret scanner passes clean source code with zero false positives');

    // -----------------------------------------------------------------------
    // SUITE 11: Single-Hit AI Rate Limiter & Concurrency Cleanup
    // -----------------------------------------------------------------------
    console.log('\n▶ SUITE 11: Single-Hit AI Rate Limiter & Concurrency Cleanup');
    resetAiTrafficForTests();
    const fakeReq: any = { authUser: { uid: 'rate-limit-test-user' }, ip: '127.0.0.1', socket: {} };
    const fakeRes: any = new EventEmitter();
    fakeRes.setHeader = () => {};
    fakeRes.status = () => fakeRes;
    fakeRes.json = () => fakeRes;
    let nextCalls = 0;
    limitAiTraffic(fakeReq, fakeRes, () => {
      nextCalls++;
    });
    assert(
      nextCalls === 1 &&
        getAiWindowCountForKey('uid:rate-limit-test-user') === 1 &&
        getAiTrafficStats().activeAiRequests === 1,
      'limitAiTraffic counts a single request once and increments active concurrency to 1'
    );
    fakeRes.emit('finish');
    fakeRes.emit('close');
    assert(
      getAiTrafficStats().activeAiRequests === 0,
      'limitAiTraffic releases active concurrency idempotently on finish/close'
    );

    // Verify aiRouter has ZERO unscoped router-level middleware (so /api/v1/* and unknown /api/* are never intercepted)
    // and each AI route mounts limitAiTraffic exactly once (never double-mounted).
    const unscopedAiMiddleware = (aiRouter.stack || []).filter((layer: any) => !layer.route);
    const routeLimitCounts = (aiRouter.stack || [])
      .filter((layer: any) => Boolean(layer.route))
      .map((layer: any) =>
        (layer.route.stack || []).filter((s: any) => s.handle === limitAiTraffic).length
      );
    assert(
      unscopedAiMiddleware.length === 0 &&
        routeLimitCounts.length === 5 &&
        routeLimitCounts.every((count: number) => count === 1),
      'aiRouter has zero unscoped middleware and mounts limitAiTraffic exactly once on each of the 5 AI routes',
      `unscoped=${unscopedAiMiddleware.length}, routeCounts=${JSON.stringify(routeLimitCounts)}`
    );
    resetAiTrafficForTests();

    // -----------------------------------------------------------------------
    // SUITE 12: UTF-8 Byte Chunking & Quality Gate / Trust Score Honesty
    // -----------------------------------------------------------------------
    console.log('\n▶ SUITE 12: UTF-8 Byte Chunking & Quality Gate / Trust Score Honesty');
    const wideRows = Array.from({ length: 10 }, (_, idx) => ({
      id: idx,
      text: '🚀'.repeat(400), // 1600 UTF-8 bytes per row (4 bytes/char vs 2 UTF-16 code units)
    }));
    const byteChunks = chunkRowsByUtf8Bytes(wideRows, 4000, 100);
    assert(
      byteChunks.length >= 4 && byteChunks.every((c) => c.byteSize <= 4000),
      'chunkRowsByUtf8Bytes respects exact UTF-8 byte budget even with multibyte emoji payloads',
      `chunks=${byteChunks.length}, maxBytes=${Math.max(...byteChunks.map((c) => c.byteSize))}`
    );
    assert(
      measureUtf8Bytes('🚀') === 4,
      'measureUtf8Bytes accurately reports 4 bytes for 4-byte UTF-8 character'
    );

    const fixture = buildMinimalDatasetFixture();
    const trust = calculateDataTrustScore(fixture);
    assert(
      trust.breakdown.referentialIntegrity.status === 'NOT_EVALUATED' &&
        trust.breakdown.referentialIntegrity.score === 0,
      'Trust score marks 0-contract referential integrity as NOT_EVALUATED (not fabricated 95)'
    );
    assert(
      trust.breakdown.freshness.status === 'NOT_EVALUATED' &&
        trust.breakdown.schemaStability.status === 'NOT_EVALUATED',
      'Trust score marks static-file freshness and uncompared schema stability as NOT_EVALUATED'
    );

    const qg = evaluateProductionQualityGate(fixture);
    const qgText = JSON.stringify(qg);
    assert(
      !qgText.includes('no server-side identity'),
      'Quality Gate no longer reports stale "no server-side identity" claim'
    );
    assert(
      qg.domains.some((d) => d.status === 'NOT_EVALUATED'),
      'Quality Gate uses explicit NOT_EVALUATED status for unverified platform checks'
    );
    assert(
      qg.releaseReady === false,
      'Quality Gate does not claim releaseReady when unverified checks remain NOT_EVALUATED'
    );

    // -----------------------------------------------------------------------
    // SUITE 12B: Versioned Dataset Persistence, Legacy Migration & Strict SHA-256
    // -----------------------------------------------------------------------
    console.log('\n▶ SUITE 12B: Versioned Dataset Contract, Legacy Migration & Strict SHA-256');
    const serializedInline = serializeDatasetForServer(fixture, { omitRows: false });
    const parsedRequest = saveDatasetRequestSchema.parse({
      ...serializedInline,
      storageMode: 'INLINE_JSON',
    });
    const normalizedRecord = buildNormalizedPersistedDataset('ds-roundtrip-1', parsedRequest, 3);
    const restoredInline = deserializeDatasetFromServer(normalizedRecord, { id: 'ds-roundtrip-1' });
    assert(
      restoredInline !== null &&
        isRestorableDataset(restoredInline) &&
        restoredInline.qualityReport.healthScore === 'EXCELLENT' &&
        restoredInline.model.factTable.name === 'Fact_Sales' &&
        restoredInline.domain.inferredDomain === 'Sales' &&
        restoredInline.cleanedRows.length === 3,
      'Inline PersistedDataset v1 round-trips completely through serializer, Zod validator, and isRestorableDataset'
    );

    const legacyPreV1Payload = {
      id: 'ds-legacy-1',
      filename: 'legacy_sales.csv',
      cleanedRows: [{ region: 'North', revenue: 500 }],
      columnProfiles: fixture.columnProfiles,
      cleaningActions: [],
      qualityIssues: [],
      kpis: [],
      domain: null,
    };
    const migratedLegacy = deserializeDatasetFromServer(legacyPreV1Payload, { id: 'ds-legacy-1' });
    assert(
      migratedLegacy !== null &&
        isRestorableDataset(migratedLegacy) &&
        migratedLegacy.qualityReport.rowCount === 1 &&
        migratedLegacy.model.factTable.name === 'Fact_legacy_sales' &&
        migratedLegacy.transformationLog.length === 0,
      'Legacy pre-v1 PostgreSQL dataset payload migrates cleanly into a restorable DatasetState'
    );

    const realSha = await computeSha256Hex('aura-integrity-check');
    const nodeSha = crypto.createHash('sha256').update('aura-integrity-check', 'utf8').digest('hex');
    assert(realSha === nodeSha, 'computeSha256Hex matches genuine Node SHA-256 digest');

    const cryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    let shaUnavailableThrew = false;
    try {
      Object.defineProperty(globalThis, 'crypto', {
        value: {},
        configurable: true,
        writable: true,
      });
      await computeSha256Hex('must-fail-without-subtle');
    } catch (err) {
      shaUnavailableThrew =
        err instanceof Error && err.message.includes('crypto.subtle');
    } finally {
      if (cryptoDescriptor) {
        Object.defineProperty(globalThis, 'crypto', cryptoDescriptor);
      }
    }
    assert(
      shaUnavailableThrew,
      'computeSha256Hex rejects loudly when crypto.subtle is unavailable (no fake FNV fallback)'
    );

    // Aggregate dataset byte & row schema limits (cannot claim 100MB / 250k ceiling while accepting 750MB+)
    const oversizedBytesParse = saveDatasetRequestSchema.safeParse({
      ...serializedInline,
      storageMode: 'CHUNKED_DB',
      expectedByteSize: MAX_DATASET_BYTE_SIZE + 1,
      totalRowCount: 100,
      chunkCount: 10,
    });
    const oversizedRowsParse = saveDatasetRequestSchema.safeParse({
      ...serializedInline,
      storageMode: 'CHUNKED_DB',
      expectedByteSize: 1024,
      totalRowCount: MAX_DATASET_ROW_COUNT + 1,
      chunkCount: 10,
    });
    assert(
      !oversizedBytesParse.success && !oversizedRowsParse.success,
      'saveDatasetRequestSchema enforces MAX_DATASET_BYTE_SIZE (100 MB) and MAX_DATASET_ROW_COUNT (250k rows)'
    );

    assert(
      MANDATORY_AUDIT_ACTIONS.has('DELETE_DATASET') &&
        MANDATORY_AUDIT_ACTIONS.has('CREATE_INVITATION') &&
        MANDATORY_AUDIT_ACTIONS.has('ACCEPT_INVITATION') &&
        MANDATORY_AUDIT_ACTIONS.has('FINALIZE_DATASET'),
      'Mandatory audit policy marks critical dataset, invitation, and governance actions as required'
    );

    // -----------------------------------------------------------------------
    // SUITE 13: Live PostgreSQL Transactional & Multi-Tenant Integration Tests
    // -----------------------------------------------------------------------
    if (isDatabaseConfigured() && readyBody.databaseReachable) {
      console.log('\n▶ SUITE 13: Live PostgreSQL Transactional & Multi-Tenant Integration Tests');
      const runSuffix = crypto.randomBytes(4).toString('hex');
      const ownerUid = `test-owner-${runSuffix}`;
      const inviteeUid = `test-invitee-${runSuffix}`;
      const ownerEmail = `owner.${runSuffix}@aura.test`;
      const inviteeEmail = `invitee.${runSuffix}@aura.test`;
      const stagedDatasetId = `ds-stage-${runSuffix}`;

      try {
        // 13A: Atomic user + personal workspace provisioning
        const ownerRecord = await getOrCreateUser(ownerUid, ownerEmail, 'Test Owner', false);
        const inviteeRecord = await getOrCreateUser(inviteeUid, inviteeEmail, 'Test Invitee', false);
        assert(
          Boolean(ownerRecord.defaultWorkspaceId && inviteeRecord.defaultWorkspaceId),
          'getOrCreateUser provisions user and personal workspace transactionally in PostgreSQL'
        );

        // 13B: Unverified email rejected; concurrent verified invitation redemption (1 winner); no role demotion
        const { oneTimeToken } = await createWorkspaceInvitation({
          workspaceId: ownerRecord.defaultWorkspaceId,
          email: inviteeEmail,
          role: 'Editor',
          invitedByUid: ownerUid,
        });

        let unverifiedRejected = false;
        try {
          await redeemWorkspaceInvitation({
            rawToken: oneTimeToken,
            userUid: inviteeUid,
            userEmail: inviteeEmail,
            emailVerified: false,
          });
        } catch (err) {
          unverifiedRejected = err instanceof Error && err.message === 'INVITATION_EMAIL_UNVERIFIED';
        }
        assert(
          unverifiedRejected,
          'Invitation redemption rejects unverified email accounts (INVITATION_EMAIL_UNVERIFIED)'
        );

        const raceResults = await Promise.allSettled([
          redeemWorkspaceInvitation({
            rawToken: oneTimeToken,
            userUid: inviteeUid,
            userEmail: inviteeEmail,
            emailVerified: true,
          }),
          redeemWorkspaceInvitation({
            rawToken: oneTimeToken,
            userUid: inviteeUid,
            userEmail: inviteeEmail,
            emailVerified: true,
          }),
        ]);

        const fulfilledCount = raceResults.filter((r) => r.status === 'fulfilled').length;
        const rejectedReasons = raceResults
          .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
          .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)));

        assert(
          fulfilledCount === 1 && rejectedReasons.length === 1 && rejectedReasons[0] === 'INVITATION_USED',
          'Concurrent invitation redemption allows exactly 1 winner and rejects duplicate with INVITATION_USED',
          `fulfilled=${fulfilledCount}, rejected=${rejectedReasons.join(',')}`
        );

        // Role demotion protection: inviting an existing Editor as Viewer must preserve Editor role
        const { oneTimeToken: lowerRoleToken } = await createWorkspaceInvitation({
          workspaceId: ownerRecord.defaultWorkspaceId,
          email: inviteeEmail,
          role: 'Viewer',
          invitedByUid: ownerUid,
        });
        const demotionCheck = await redeemWorkspaceInvitation({
          rawToken: lowerRoleToken,
          userUid: inviteeUid,
          userEmail: inviteeEmail,
          emailVerified: true,
        });
        assert(
          demotionCheck.role === 'Editor' && selectHigherWorkspaceRole('Owner', 'Viewer') === 'Owner',
          'Redeeming a lower-role invitation never demotes an existing member or Owner',
          `effectiveRole=${demotionCheck.role}`
        );

        const membershipRows = await db
          .select()
          .from(workspaceMembers)
          .where(eq(workspaceMembers.userUid, inviteeUid));
        assert(
          membershipRows.some(
            (m) => m.workspaceId === ownerRecord.defaultWorkspaceId && m.role === 'Editor'
          ),
          'Invitation transaction persisted workspace membership role cleanly without demotion'
        );

        // 13C: Staged chunked dataset upload state visibility + full chunked round-trip
        const chunkedPayload = saveDatasetRequestSchema.parse({
          ...serializeDatasetForServer(fixture, { omitRows: true }),
          id: stagedDatasetId,
          storageMode: 'CHUNKED_DB',
          totalRowCount: fixture.cleanedRows.length,
          chunkCount: 2,
          expectedByteSize: 256,
        });
        await upsertWorkspaceDatasetAtomic({
          parsed: chunkedPayload,
          workspaceId: ownerRecord.defaultWorkspaceId,
          actorUid: ownerUid,
          actorEmail: ownerEmail,
          actorRole: 'Owner',
        });

        const chunk0 = fixture.cleanedRows.slice(0, 2);
        const chunk1 = fixture.cleanedRows.slice(2);
        const c0Res = await saveDatasetChunkLocked({
          datasetId: stagedDatasetId,
          actorUid: ownerUid,
          chunkIndex: 0,
          rows: chunk0,
        });
        const c1Res = await saveDatasetChunkLocked({
          datasetId: stagedDatasetId,
          actorUid: ownerUid,
          chunkIndex: 1,
          rows: chunk1,
        });
        assert(
          c0Res.status === 201 && c1Res.status === 201,
          'Row-locked saveDatasetChunkLocked persists staged dataset chunks cleanly'
        );

        const readyBeforeFinalize = await db
          .select({ id: datasets.id })
          .from(datasets)
          .where(eq(datasets.uploadState, 'READY'));
        assert(
          !readyBeforeFinalize.some((d) => d.id === stagedDatasetId),
          'Staged UPLOADING dataset is excluded from READY dataset queries until finalized'
        );

        // Concurrent finalization + late chunk upload race under SELECT ... FOR UPDATE lock
        const [finalizeRaceRes, lateChunkRes] = await Promise.all([
          finalizeDatasetUploadLocked({
            datasetId: stagedDatasetId,
            actorUid: ownerUid,
            actorEmail: ownerEmail,
          }),
          saveDatasetChunkLocked({
            datasetId: stagedDatasetId,
            actorUid: ownerUid,
            chunkIndex: 1,
            rows: [{ order_date: '2026-04-01', region: 'East', revenue: 999 }],
          }),
        ]);
        assert(
          finalizeRaceRes.status === 200 && lateChunkRes.status === 409,
          'Concurrent finalize + late conflicting chunk race is serialized by row lock (finalize succeeds, late chunk gets 409)',
          `finalize=${finalizeRaceRes.status}, lateChunk=${lateChunkRes.status}`
        );

        // Post-finalization chunk upload is also strictly rejected with 409
        const postFinalizeChunk = await saveDatasetChunkLocked({
          datasetId: stagedDatasetId,
          actorUid: ownerUid,
          chunkIndex: 0,
          rows: chunk0,
        });
        assert(
          postFinalizeChunk.status === 409,
          'Chunk uploads against READY finalized datasets are rejected with 409'
        );

        const [storedChunkedHeader] = await db
          .select()
          .from(datasets)
          .where(eq(datasets.id, stagedDatasetId));
        const storedChunks = await db
          .select({ rowsJson: datasetChunks.rowsJson })
          .from(datasetChunks)
          .where(eq(datasetChunks.datasetId, stagedDatasetId));
        const reassembled = deserializeDatasetFromServer(storedChunkedHeader.payloadJson, {
          id: storedChunkedHeader.id,
          reassembledRows: storedChunks.flatMap((c) => (Array.isArray(c.rowsJson) ? c.rowsJson : [])),
        });
        assert(
          reassembled !== null &&
            isRestorableDataset(reassembled) &&
            reassembled.cleanedRows.length === 3 &&
            reassembled.qualityReport.healthScore === 'EXCELLENT' &&
            reassembled.model.factTable.name === 'Fact_Sales',
          'Chunked dataset survives row-locked finalization and reassembles into a restorable DatasetState'
        );

        // Abandoned UPLOADING cleanup deletes stale staged rows without touching READY datasets
        const abandonedId = `ds-abandoned-${runSuffix}`;
        await upsertWorkspaceDatasetAtomic({
          parsed: saveDatasetRequestSchema.parse({
            ...serializeDatasetForServer(fixture, { omitRows: true }),
            id: abandonedId,
            storageMode: 'CHUNKED_DB',
            totalRowCount: 3,
            chunkCount: 1,
            expectedByteSize: 128,
          }),
          workspaceId: ownerRecord.defaultWorkspaceId,
          actorUid: ownerUid,
          actorEmail: ownerEmail,
          actorRole: 'Owner',
        });
        await db
          .update(datasets)
          .set({ updatedAt: new Date(Date.now() - 4 * 60 * 60 * 1000) })
          .where(eq(datasets.id, abandonedId));
        const cleanedCount = await cleanupAbandonedUploads(60 * 60 * 1000);
        const [stillExistsAbandoned] = await db.select().from(datasets).where(eq(datasets.id, abandonedId));
        const [stillExistsReady] = await db.select().from(datasets).where(eq(datasets.id, stagedDatasetId));
        assert(
          cleanedCount >= 1 && !stillExistsAbandoned && Boolean(stillExistsReady),
          'cleanupAbandonedUploads removes stale UPLOADING datasets while preserving READY datasets'
        );

        // 13D: Inline dataset PostgreSQL round-trip
        const inlineResult = await upsertWorkspaceDatasetAtomic({
          parsed: saveDatasetRequestSchema.parse({
            ...serializeDatasetForServer(fixture, { omitRows: false }),
            id: undefined,
            storageMode: 'INLINE_JSON',
          }),
          workspaceId: ownerRecord.defaultWorkspaceId,
          actorUid: ownerUid,
          actorEmail: ownerEmail,
          actorRole: 'Owner',
        });
        const [storedInline] = await db
          .select()
          .from(datasets)
          .where(eq(datasets.id, inlineResult.id));
        const restoredFromDb = deserializeDatasetFromServer(storedInline?.payloadJson, {
          id: storedInline?.id,
        });
        assert(
          restoredFromDb !== null &&
            isRestorableDataset(restoredFromDb) &&
            restoredFromDb.cleanedRows.length === 3 &&
            restoredFromDb.qualityReport.healthScore === 'EXCELLENT' &&
            restoredFromDb.model.factTable.name === 'Fact_Sales',
          'Inline dataset survives PostgreSQL persistence and passes isRestorableDataset on reload'
        );

        // 13E: Concurrent cross-workspace write race on datasets (atomic conflict prevention)
        const contestedDatasetId = `ds-race-${runSuffix}`;
        const wsAPayload = saveDatasetRequestSchema.parse({
          ...serializeDatasetForServer({ ...fixture, filename: 'tenant_a_secret.csv' }, { omitRows: false }),
          id: contestedDatasetId,
          storageMode: 'INLINE_JSON',
        });
        const wsBPayload = saveDatasetRequestSchema.parse({
          ...serializeDatasetForServer({ ...fixture, filename: 'tenant_b_hijack.csv' }, { omitRows: false }),
          id: contestedDatasetId,
          storageMode: 'INLINE_JSON',
        });

        const datasetRace = await Promise.allSettled([
          upsertWorkspaceDatasetAtomic({
            parsed: wsAPayload,
            workspaceId: ownerRecord.defaultWorkspaceId,
            actorUid: ownerUid,
            actorEmail: ownerEmail,
            actorRole: 'Owner',
          }),
          upsertWorkspaceDatasetAtomic({
            parsed: wsBPayload,
            workspaceId: inviteeRecord.defaultWorkspaceId,
            actorUid: inviteeUid,
            actorEmail: inviteeEmail,
            actorRole: 'Owner',
          }),
        ]);

        const dsFulfilled = datasetRace.filter((r) => r.status === 'fulfilled');
        const dsRejected = datasetRace.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
        assert(
          dsFulfilled.length === 1 &&
            dsRejected.length === 1 &&
            dsRejected[0].reason instanceof CrossTenantWriteConflictError,
          'Concurrent cross-workspace dataset write race allows exactly 1 winner and blocks the other atomically',
          `fulfilled=${dsFulfilled.length}, rejected=${dsRejected.length}`
        );

        // Follow-up overwrite attempt by the losing workspace must also be blocked
        const [winnerDs] = await db.select().from(datasets).where(eq(datasets.id, contestedDatasetId));
        const loserWorkspaceId =
          winnerDs.workspaceId === ownerRecord.defaultWorkspaceId
            ? inviteeRecord.defaultWorkspaceId
            : ownerRecord.defaultWorkspaceId;
        const loserActorUid =
          winnerDs.workspaceId === ownerRecord.defaultWorkspaceId ? inviteeUid : ownerUid;
        const loserActorEmail =
          winnerDs.workspaceId === ownerRecord.defaultWorkspaceId ? inviteeEmail : ownerEmail;
        let followUpBlocked = false;
        try {
          await upsertWorkspaceDatasetAtomic({
            parsed: wsBPayload,
            workspaceId: loserWorkspaceId,
            actorUid: loserActorUid,
            actorEmail: loserActorEmail,
            actorRole: 'Owner',
          });
        } catch (err) {
          followUpBlocked = err instanceof CrossTenantWriteConflictError;
        }
        assert(
          followUpBlocked,
          'Post-race cross-workspace dataset overwrite attempt is rejected atomically'
        );

        // 13F: Concurrent cross-workspace write race on dashboards
        const contestedDashId = `dash-race-${runSuffix}`;
        const dashRace = await Promise.allSettled([
          upsertWorkspaceDashboardAtomic({
            id: contestedDashId,
            workspaceId: ownerRecord.defaultWorkspaceId,
            ownerUid,
            datasetKey: 'tenant_a.csv',
            name: 'Tenant A Executive Board',
            definitionJson: { tenant: 'A' },
          }),
          upsertWorkspaceDashboardAtomic({
            id: contestedDashId,
            workspaceId: inviteeRecord.defaultWorkspaceId,
            ownerUid: inviteeUid,
            datasetKey: 'tenant_b.csv',
            name: 'Tenant B Hijack Board',
            definitionJson: { tenant: 'B' },
          }),
        ]);
        const dashFulfilled = dashRace.filter((r) => r.status === 'fulfilled');
        const dashRejected = dashRace.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
        const [winnerDash] = await db.select().from(dashboards).where(eq(dashboards.id, contestedDashId));
        assert(
          dashFulfilled.length === 1 &&
            dashRejected.length === 1 &&
            dashRejected[0].reason instanceof CrossTenantWriteConflictError &&
            Boolean(winnerDash),
          'Concurrent cross-workspace dashboard write race prevents cross-tenant overwrite atomically'
        );

        // 13G: Saved Insights PostgreSQL persistence & workspace isolation
        const insightId = `ins-test-${runSuffix}`;
        await db.insert(savedInsights).values({
          id: insightId,
          workspaceId: ownerRecord.defaultWorkspaceId,
          userUid: ownerUid,
          datasetId: inlineResult.id,
          title: 'Q1 Revenue Surge',
          insightType: 'INSIGHT',
          preview: 'Revenue rose 35% in North region.',
          targetTab: 'autonomous',
          payloadJson: { metric: 'revenue' },
        });
        const ownerInsights = await db
          .select()
          .from(savedInsights)
          .where(eq(savedInsights.workspaceId, ownerRecord.defaultWorkspaceId));
        const otherWsInsights = await db
          .select()
          .from(savedInsights)
          .where(eq(savedInsights.workspaceId, inviteeRecord.defaultWorkspaceId));
        assert(
          ownerInsights.some((i) => i.id === insightId) &&
            !otherWsInsights.some((i) => i.id === insightId),
          'saved_insights persists bookmarks in PostgreSQL isolated strictly to the owning workspace'
        );

        // 13H: Dashboard CRUD, Optimistic Locking (409 conflict), Revision History & Cascade Delete
        const versionedDashId = `dash-ver-${runSuffix}`;
        const createdDash = await upsertWorkspaceDashboardAtomic({
          id: versionedDashId,
          workspaceId: ownerRecord.defaultWorkspaceId,
          ownerUid,
          datasetKey: 'fixture_sales.csv',
          name: 'Q1 Executive Board',
          status: 'SAVED',
          versionComment: 'Initial save',
          definitionJson: { specVersion: 1, title: 'Q1 Executive Board', visuals: [] },
        });
        assert(
          createdDash.version === 1 && createdDash.status === 'SAVED',
          'upsertWorkspaceDashboardAtomic initializes dashboard at v1 with SAVED status',
          `version=${createdDash.version}, status=${createdDash.status}`
        );

        const patchedDash = await patchWorkspaceDashboardAtomic({
          id: versionedDashId,
          workspaceId: ownerRecord.defaultWorkspaceId,
          actorUid: ownerUid,
          name: 'Q1 Executive Board (Published)',
          status: 'PUBLISHED',
          expectedVersion: 1,
          versionComment: 'Published for board review',
          definitionJson: { specVersion: 1, title: 'Q1 Executive Board (Published)', visuals: [] },
        });
        assert(
          patchedDash !== null && patchedDash.version === 2 && patchedDash.status === 'PUBLISHED',
          'patchWorkspaceDashboardAtomic increments version 1 -> 2 and updates status to PUBLISHED',
          `version=${patchedDash?.version}, status=${patchedDash?.status}`
        );

        let optimisticConflictCaught = false;
        let conflictCurrentVersion = 0;
        try {
          await patchWorkspaceDashboardAtomic({
            id: versionedDashId,
            workspaceId: ownerRecord.defaultWorkspaceId,
            actorUid: ownerUid,
            name: 'Stale Overwrite Attempt',
            expectedVersion: 1,
          });
        } catch (err) {
          if (err instanceof OptimisticLockConflictError) {
            optimisticConflictCaught = true;
            conflictCurrentVersion = err.currentVersion;
          }
        }
        assert(
          optimisticConflictCaught && conflictCurrentVersion === 2,
          'Stale expectedVersion triggers OptimisticLockConflictError reporting currentVersion=2',
          `caught=${optimisticConflictCaught}, currentVersion=${conflictCurrentVersion}`
        );

        const persistedVersions = await db
          .select()
          .from(dashboardVersions)
          .where(eq(dashboardVersions.dashboardId, versionedDashId));
        assert(
          persistedVersions.length === 2 &&
            persistedVersions.some((v) => v.versionNumber === 1) &&
            persistedVersions.some((v) => v.versionNumber === 2),
          'dashboard_versions persists immutable v1 and v2 snapshots in PostgreSQL',
          `versions=${JSON.stringify(persistedVersions.map((v) => v.versionNumber))}`
        );

        await db.delete(dashboards).where(eq(dashboards.id, versionedDashId));
        const versionsAfterDelete = await db
          .select()
          .from(dashboardVersions)
          .where(eq(dashboardVersions.dashboardId, versionedDashId));
        assert(
          versionsAfterDelete.length === 0,
          'Deleting a dashboard cascades and removes its dashboard_versions rows'
        );

        // 13I: Production Audit Remediation Checks (Upload Limits, Invitation Expiry, Audit Logs, AI Budget, RLS)
        // 1) Cumulative chunk upload overshoot against declared expectedByteSize -> HTTP 413
        const declaredCapId = `ds-cap-${runSuffix}`;
        await upsertWorkspaceDatasetAtomic({
          parsed: saveDatasetRequestSchema.parse({
            ...serializeDatasetForServer(fixture, { omitRows: true }),
            id: declaredCapId,
            storageMode: 'CHUNKED_DB',
            totalRowCount: 3,
            chunkCount: 1,
            expectedByteSize: 64,
          }),
          workspaceId: ownerRecord.defaultWorkspaceId,
          actorUid: ownerUid,
          actorEmail: ownerEmail,
          actorRole: 'Owner',
        });
        const overshootChunkRes = await saveDatasetChunkLocked({
          datasetId: declaredCapId,
          actorUid: ownerUid,
          chunkIndex: 0,
          rows: fixture.cleanedRows,
        });
        assert(
          overshootChunkRes.status === 413,
          'saveDatasetChunkLocked enforces cumulative declared byte ceiling and rejects overshoots with HTTP 413',
          `status=${overshootChunkRes.status}`
        );

        // 2) Workspace-level storage byte quota enforcement
        const prevWsStorageLimit = process.env.MAX_WORKSPACE_STORAGE_BYTES;
        process.env.MAX_WORKSPACE_STORAGE_BYTES = '300';
        let wsStorageBlocked = false;
        try {
          await upsertWorkspaceDatasetAtomic({
            parsed: saveDatasetRequestSchema.parse({
              ...serializeDatasetForServer(fixture, { omitRows: false }),
              id: `ds-ws-quota-${runSuffix}`,
              storageMode: 'INLINE_JSON',
              expectedByteSize: 1024,
            }),
            workspaceId: ownerRecord.defaultWorkspaceId,
            actorUid: ownerUid,
            actorEmail: ownerEmail,
            actorRole: 'Owner',
          });
        } catch (err) {
          wsStorageBlocked = err instanceof WorkspaceQuotaExceededError;
        } finally {
          if (prevWsStorageLimit === undefined) delete process.env.MAX_WORKSPACE_STORAGE_BYTES;
          else process.env.MAX_WORKSPACE_STORAGE_BYTES = prevWsStorageLimit;
        }
        assert(
          wsStorageBlocked,
          'upsertWorkspaceDatasetAtomic enforces workspace-level aggregate storage byte quota'
        );

        // 3) Invitation expiry persists EXPIRED status across transaction boundary even when throwing INVITATION_EXPIRED
        const expiredInvite = await createWorkspaceInvitation({
          workspaceId: ownerRecord.defaultWorkspaceId,
          email: inviteeEmail,
          role: 'Viewer',
          invitedByUid: ownerUid,
          invitedByEmail: ownerEmail,
          invitedByRole: 'Owner',
        });
        await db
          .update(invitations)
          .set({ expiresAt: new Date(Date.now() - 60_000) })
          .where(eq(invitations.id, expiredInvite.invitation.id));
        let expiredErrorThrown = false;
        try {
          await redeemWorkspaceInvitation({
            rawToken: expiredInvite.oneTimeToken,
            userUid: inviteeUid,
            userEmail: inviteeEmail,
            emailVerified: true,
          });
        } catch (err) {
          expiredErrorThrown = err instanceof Error && err.message === 'INVITATION_EXPIRED';
        }
        const [reloadedExpiredInvite] = await db
          .select({ status: invitations.status })
          .from(invitations)
          .where(eq(invitations.id, expiredInvite.invitation.id));
        assert(
          expiredErrorThrown && reloadedExpiredInvite?.status === 'EXPIRED',
          'Expired invitation persists status=EXPIRED cleanly without rolling back when throwing INVITATION_EXPIRED',
          `threw=${expiredErrorThrown}, persistedStatus=${reloadedExpiredInvite?.status}`
        );

        // 4) Mandatory server audit logs persisted & failure aborts mandatory audit
        const wsAudits = await db
          .select({ action: auditLogs.action })
          .from(auditLogs)
          .where(eq(auditLogs.workspaceId, ownerRecord.defaultWorkspaceId));
        assert(
          wsAudits.some((a) => a.action === 'CREATE_INVITATION') &&
            wsAudits.some((a) => a.action === 'ACCEPT_INVITATION'),
          'Mandatory transactional audit logs persist CREATE_INVITATION and ACCEPT_INVITATION records'
        );
        let mandatoryAuditThrew = false;
        try {
          await recordServerAuditLog(
            {
              workspaceId: ownerRecord.defaultWorkspaceId,
              actorUid: ownerUid,
              actorEmail: ownerEmail,
              actorRole: 'Owner',
              action: 'DELETE_DATASET',
              targetType: 'DATASET',
              targetId: 'ds-audit-fail-test',
              details: 'Synthetic failure test',
            },
            {
              tx: {
                insert: () => {
                  throw new Error('simulated audit write failure');
                },
              } as any,
            }
          );
        } catch {
          mandatoryAuditThrew = true;
        }
        assert(
          mandatoryAuditThrew,
          'recordServerAuditLog propagates error for MANDATORY_AUDIT_ACTIONS so transactions roll back cleanly'
        );

        // 5) Persistent per-workspace monthly AI request & token budget ledger (atomic reservation + loud reconciliation)
        const prevAiReqQuota = process.env.MAX_AI_MONTHLY_REQUESTS_PER_WORKSPACE;
        const prevAiTokQuota = process.env.MAX_AI_MONTHLY_TOKENS_PER_WORKSPACE;
        process.env.MAX_AI_MONTHLY_REQUESTS_PER_WORKSPACE = '3';
        process.env.MAX_AI_MONTHLY_TOKENS_PER_WORKSPACE = '1000';
        try {
          await recordWorkspaceAiUsage(ownerRecord.defaultWorkspaceId, 350, ownerUid);
          const budgetBeforeCap = await checkWorkspaceAiBudget(ownerRecord.defaultWorkspaceId, ownerUid);
          const reservedOne = await reserveWorkspaceAiBudget({
            workspaceId: ownerRecord.defaultWorkspaceId,
            userUid: ownerUid,
            reservedTokens: 100,
          });
          assert(
            budgetBeforeCap.allowed === true &&
              budgetBeforeCap.requestsCount >= 1 &&
              reservedOne.allowed === true &&
              reservedOne.reservation !== null,
            'checkWorkspaceAiBudget and reserveWorkspaceAiBudget reserve quota inside tenant RLS transaction'
          );

          // Concurrent reservation race when only 1 request remains (quota=3, used=2 -> 1 winner, 4 denied)
          const concurrentReservations = await Promise.all(
            Array.from({ length: 5 }, () =>
              reserveWorkspaceAiBudget({
                workspaceId: ownerRecord.defaultWorkspaceId,
                userUid: ownerUid,
                reservedTokens: 50,
              })
            )
          );
          const allowedReservations = concurrentReservations.filter((r) => r.allowed);
          const deniedReservations = concurrentReservations.filter((r) => !r.allowed);
          assert(
            allowedReservations.length === 1 && deniedReservations.length === 4,
            'Concurrent reserveWorkspaceAiBudget serializes on SELECT ... FOR UPDATE with zero budget overrun',
            `allowed=${allowedReservations.length}, denied=${deniedReservations.length}`
          );

          if (reservedOne.reservation) {
            const reconciled = await reconcileWorkspaceAiUsage(reservedOne.reservation, 220);
            assert(
              reconciled.estimatedTokens >= 470,
              'reconcileWorkspaceAiUsage adjusts reserved tokens to actual usage cleanly'
            );
          }

          if (allowedReservations[0]?.reservation) {
            await releaseWorkspaceAiReservation(allowedReservations[0].reservation);
          }

          const budgetAfterRelease = await checkWorkspaceAiBudget(ownerRecord.defaultWorkspaceId, ownerUid);
          assert(
            budgetAfterRelease.allowed === true,
            'releaseWorkspaceAiReservation restores unused request quota after failed/rejected AI calls'
          );

          let ledgerErrorPropagated = false;
          try {
            await reconcileWorkspaceAiUsage(
              {
                workspaceId: `ws-nonexistent-${runSuffix}`,
                userUid: ownerUid,
                monthKey: '2026-01',
                reservedTokens: 10,
                settled: false,
              },
              50
            );
          } catch (err) {
            ledgerErrorPropagated = err instanceof AiUsageLedgerError;
          }
          assert(
            ledgerErrorPropagated,
            'reconcileWorkspaceAiUsage throws AiUsageLedgerError loudly instead of swallowing failures'
          );

          await recordWorkspaceAiUsage(ownerRecord.defaultWorkspaceId, 600, ownerUid);
          const budgetAfterCap = await checkWorkspaceAiBudget(ownerRecord.defaultWorkspaceId, ownerUid);
          assert(
            budgetAfterCap.allowed === false,
            'recordWorkspaceAiUsage + checkWorkspaceAiBudget enforce persistent monthly AI request & token caps'
          );

          // Concurrent enforceAiUsageBudget token ceiling test (plenty of requests=100, tight token ceiling=4000)
          const tokenCeilUserUid = `test-aitok-${runSuffix}`;
          const tokenCeilRecord = await getOrCreateUser(
            tokenCeilUserUid,
            `aitok.${runSuffix}@aura.test`,
            'AI Token Ceil User',
            false
          );
          try {
            process.env.MAX_AI_MONTHLY_REQUESTS_PER_WORKSPACE = '100';
            process.env.MAX_AI_MONTHLY_TOKENS_PER_WORKSPACE = '4000';
            const middlewareResults = await Promise.all(
              Array.from({ length: 5 }, () => {
                return new Promise<{ allowed: boolean; status: number; code?: string; reservation?: any }>((resolve) => {
                  const req = {
                    path: '/ask',
                    originalUrl: '/api/ask',
                    body: { question: 'Total revenue by region?' },
                    workspaceId: tokenCeilRecord.defaultWorkspaceId,
                    authUser: { uid: tokenCeilUserUid },
                  } as unknown as AiBudgetAwareRequest;
                  let statusSent = 200;
                  const res = {
                    status(code: number) {
                      statusSent = code;
                      return this;
                    },
                    json(payload: any) {
                      resolve({
                        allowed: false,
                        status: statusSent,
                        code: payload?.code,
                      });
                      return this;
                    },
                  } as any;
                  void enforceAiUsageBudget(req, res, () => {
                    resolve({
                      allowed: true,
                      status: 200,
                      reservation: req.aiBudgetReservation,
                    });
                  });
                });
              })
            );
            const passedMiddleware = middlewareResults.filter((r) => r.allowed);
            const blockedMiddleware = middlewareResults.filter((r) => !r.allowed && r.status === 429 && r.code === 'AI_USAGE_BUDGET_EXCEEDED');
            assert(
              passedMiddleware.length === 2 && blockedMiddleware.length === 3,
              'enforceAiUsageBudget enforces monthly token ceiling concurrently via pre-call token reservation (429 AI_USAGE_BUDGET_EXCEEDED)',
              `passed=${passedMiddleware.length}, blocked=${blockedMiddleware.length}`
            );
            for (const item of passedMiddleware) {
              if (item.reservation) {
                await releaseWorkspaceAiReservation(item.reservation);
              }
            }
          } finally {
            await db.delete(users).where(eq(users.uid, tokenCeilUserUid));
          }
        } finally {
          if (prevAiReqQuota === undefined) delete process.env.MAX_AI_MONTHLY_REQUESTS_PER_WORKSPACE;
          else process.env.MAX_AI_MONTHLY_REQUESTS_PER_WORKSPACE = prevAiReqQuota;
          if (prevAiTokQuota === undefined) delete process.env.MAX_AI_MONTHLY_TOKENS_PER_WORKSPACE;
          else process.env.MAX_AI_MONTHLY_TOKENS_PER_WORKSPACE = prevAiTokQuota;
        }

        // 6) SQL-layer PostgreSQL FORCE ROW LEVEL SECURITY enforcement, startup validation & non-superuser SQL_USER check
        const startupRlsCheck = await verifyStartupDatabaseRls({ failOnUnreachable: true });
        assert(
          startupRlsCheck.checked && startupRlsCheck.reachable && startupRlsCheck.enforced,
          'verifyStartupDatabaseRls verifies FORCE ROW LEVEL SECURITY and active SQL_USER membership at startup'
        );

        const rlsVerification = await verifyDatabaseRlsEnforcement();
        assert(
          rlsVerification.roleValid &&
            rlsVerification.canAssumeRole &&
            rlsVerification.forcedTablesCount === TENANT_RLS_TABLES.length &&
            rlsVerification.missingForcedTables.length === 0,
          'verifyDatabaseRlsEnforcement confirms non-bypass aura_tenant_rls role is assumable and FORCE ROW LEVEL SECURITY is active on all 13 tenant tables',
          JSON.stringify(rlsVerification)
        );

        const outsiderUid = `test-outsider-${runSuffix}`;
        const outsiderEmail = `outsider.${runSuffix}@aura.test`;
        await getOrCreateUser(outsiderUid, outsiderEmail, 'Outsider', false);
        const runtimeProbeRole = `aura_ci_probe_${runSuffix}`;
        const runtimeProbePassword = crypto.randomBytes(16).toString('hex');
        let runtimeProbePool: Pool | null = null;
        try {
          const ownerSeenDatasets = await withTenantTransaction(ownerUid, (tx) =>
            tx.select({ id: datasets.id, workspaceId: datasets.workspaceId }).from(datasets)
          );
          const outsiderSeenDatasets = await withTenantTransaction(outsiderUid, (tx) =>
            tx.select({ id: datasets.id, workspaceId: datasets.workspaceId }).from(datasets)
          );
          assert(
            ownerSeenDatasets.some((d) => d.workspaceId === ownerRecord.defaultWorkspaceId) &&
              !outsiderSeenDatasets.some((d) => d.workspaceId === ownerRecord.defaultWorkspaceId),
            'PostgreSQL RLS restricts unrestricted SELECT * FROM datasets strictly to workspaces accessible by app.current_user_uid'
          );

          let rlsInsertBlocked = false;
          try {
            await withTenantTransaction(outsiderUid, (tx) =>
              tx.insert(savedInsights).values({
                id: `ins-rls-hijack-${runSuffix}`,
                workspaceId: ownerRecord.defaultWorkspaceId,
                userUid: outsiderUid,
                datasetId: inlineResult.id,
                title: 'Unauthorized Cross-Tenant Insert',
                insightType: 'INSIGHT',
                preview: 'Should be blocked by RLS WITH CHECK policy',
                targetTab: 'autonomous',
                payloadJson: {},
              })
            );
          } catch {
            rlsInsertBlocked = true;
          }
          assert(
            rlsInsertBlocked,
            'PostgreSQL RLS WITH CHECK policy blocks cross-tenant INSERT even if application-layer workspace check is bypassed'
          );

          // Simulate separate production SQL_USER (non-superuser, non-owner) granted via ensureRlsRoleMembershipForUser
          await pool.query(
            `CREATE ROLE "${runtimeProbeRole}" LOGIN PASSWORD '${runtimeProbePassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`
          );
          runtimeProbePool = new Pool({
            host: process.env.SQL_HOST,
            port: parseSqlPort(process.env.SQL_PORT),
            user: runtimeProbeRole,
            password: runtimeProbePassword,
            database: process.env.SQL_DB_NAME,
            ssl: parseSqlSsl(process.env.SQL_SSL, process.env.SQL_SSL_REJECT_UNAUTHORIZED),
            max: 2,
          });

          let probeFailedBeforeGrant = false;
          const clientBefore = await runtimeProbePool.connect();
          try {
            await clientBefore.query('BEGIN');
            await clientBefore.query(`SET LOCAL ROLE aura_tenant_rls`);
            await clientBefore.query('ROLLBACK');
          } catch {
            probeFailedBeforeGrant = true;
            await clientBefore.query('ROLLBACK').catch(() => {});
          } finally {
            clientBefore.release();
          }

          await ensureRlsRoleMembershipForUser(pool, runtimeProbeRole);

          let probeActiveRoleAfterGrant = '';
          let probeCrossTenantRows = -1;
          let probeCrossTenantInsertBlocked = false;
          const clientAfter = await runtimeProbePool.connect();
          try {
            await clientAfter.query('BEGIN');
            await clientAfter.query(`SELECT set_config('app.current_user_uid', $1, true)`, [outsiderUid]);
            await clientAfter.query(`SET LOCAL ROLE aura_tenant_rls`);
            const roleRes = await clientAfter.query(`SELECT current_user AS active_role`);
            probeActiveRoleAfterGrant = roleRes.rows[0]?.active_role || '';
            const dsRes = await clientAfter.query(
              `SELECT id FROM public.datasets WHERE workspace_id = $1`,
              [ownerRecord.defaultWorkspaceId]
            );
            probeCrossTenantRows = dsRes.rows.length;
            try {
              await clientAfter.query(`SAVEPOINT rls_probe_sp`);
              await clientAfter.query(
                `INSERT INTO public.saved_insights (id, workspace_id, user_uid, title, insight_type, preview, target_tab, payload_json) VALUES ($1, $2, $3, 'Hijack', 'INSIGHT', 'Blocked', 'overview', '{}'::jsonb)`,
                [`ins-probe-${runSuffix}`, ownerRecord.defaultWorkspaceId, outsiderUid]
              );
            } catch {
              probeCrossTenantInsertBlocked = true;
              await clientAfter.query(`ROLLBACK TO SAVEPOINT rls_probe_sp`);
            }
            await clientAfter.query('COMMIT');
          } finally {
            clientAfter.release();
          }

          assert(
            probeFailedBeforeGrant &&
              probeActiveRoleAfterGrant === 'aura_tenant_rls' &&
              probeCrossTenantRows === 0 &&
              probeCrossTenantInsertBlocked,
            'Non-superuser runtime SQL_USER fails closed before grant, assumes aura_tenant_rls after ensureRlsRoleMembershipForUser, and stays isolated by RLS'
          );
        } finally {
          if (runtimeProbePool) {
            await runtimeProbePool.end().catch(() => {});
          }
          await pool.query(`DROP OWNED BY "${runtimeProbeRole}"`).catch(() => {});
          await pool.query(`DROP ROLE IF EXISTS "${runtimeProbeRole}"`).catch(() => {});
          await db.delete(users).where(eq(users.uid, outsiderUid));
        }
      } finally {
        // Cascade-delete synthetic test users (cleans up workspaces, memberships, invitations, datasets, chunks, dashboards, saved_insights)
        await db.delete(users).where(eq(users.uid, ownerUid));
        await db.delete(users).where(eq(users.uid, inviteeUid));
      }
    } else if (process.env.REQUIRE_LIVE_DB_TESTS === 'true') {
      assert(
        false,
        'REQUIRE_LIVE_DB_TESTS=true requires a reachable PostgreSQL database in CI',
        `configured=${isDatabaseConfigured()}, reachable=${readyBody.databaseReachable}`
      );
    } else {
      console.log('\n▶ SUITE 13: Skipped live PostgreSQL tests (database unavailable in this environment)');
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end().catch(() => {});
  }

  console.log('\n==========================================================');
  console.log(`  SECURITY SUITE COMPLETE: ${passedTests}/${totalTests} PASSED (${failedTests} FAILED)`);
  console.log('==========================================================\n');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Test runner fatal error:', err);
  process.exit(1);
});
