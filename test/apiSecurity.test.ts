/**
 * AURA API Security, Isolation, DLP, Connector SSRF & Readiness Test Suite
 */

import http from 'http';
import { createApp } from '../server.ts';
import { hasMinimumRole } from '../server/middleware/auth.ts';
import { inspectAndRedactAiPayload } from '../server/services/dlpService.ts';
import {
  generateSecureInvitationToken,
  hashInvitationToken,
} from '../server/services/invitationService.ts';
import {
  isPrivateOrBlockedIp,
  probeConnector,
} from '../server/services/connectorProbeService.ts';
import { validateGeneratedCode } from '../server/routes/aiRoutes.ts';
import { scanPii, maskPiiValue } from '../src/lib/piiDetector.ts';
import { computeDataDrift, createBaselineSnapshot } from '../src/lib/connectorEngine.ts';
import type { ColumnProfile } from '../src/types.ts';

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
    // SUITE 1: Health & Readiness Consistency
    // -----------------------------------------------------------------------
    console.log('▶ SUITE 1: Health & Readiness Consistency');
    const healthRes = await fetch(`${baseUrl}/api/health`);
    const healthBody: any = await healthRes.json();
    const readyRes = await fetch(`${baseUrl}/api/ready`);
    const readyBody: any = await readyRes.json();

    assert(healthRes.status === 200, 'GET /api/health returns 200 OK');
    assert(
      healthBody.productionReady === readyBody.productionReady,
      '/api/health and /api/ready agree on productionReady',
      `health=${healthBody.productionReady}, ready=${readyBody.productionReady}`
    );
    assert(
      Array.isArray(readyBody.productionBlockers) &&
        readyBody.productionReady === (readyBody.productionBlockers.length === 0),
      '/api/ready productionReady matches productionBlockers.length === 0'
    );
    assert(
      readyBody.productionReady ? readyRes.status === 200 : readyRes.status === 503,
      '/api/ready HTTP status code matches productionReady state',
      `status=${readyRes.status}, productionReady=${readyBody.productionReady}`
    );
    assert(
      typeof readyBody.databaseReachable === 'boolean' && typeof readyBody.coreReady === 'boolean',
      '/api/ready reports live databaseReachable and coreReady booleans',
      `databaseReachable=${readyBody.databaseReachable}, coreReady=${readyBody.coreReady}`
    );
    assert(
      healthBody.databaseReachable === readyBody.databaseReachable &&
        healthBody.coreReady === readyBody.coreReady,
      '/api/health and /api/ready agree on databaseReachable and coreReady'
    );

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
      { method: 'POST', path: '/api/v1/datasets/ds-test/chunks', body: { chunkIndex: 0, totalChunks: 1, rows: [] } },
      { method: 'GET', path: '/api/v1/dashboards' },
      { method: 'POST', path: '/api/v1/dashboards', body: { id: 'd1', name: 'Test', datasetFilename: 'a.csv', definition: {} } },
      { method: 'GET', path: '/api/v1/jobs' },
      { method: 'POST', path: '/api/v1/jobs', body: { jobType: 'DATASET_AUDIT' } },
      { method: 'GET', path: '/api/v1/invitations' },
      { method: 'POST', path: '/api/v1/invitations', body: { email: 'a@b.com', role: 'Admin' } },
      { method: 'GET', path: '/api/v1/connectors' },
      { method: 'GET', path: '/api/v1/baselines' },
      { method: 'GET', path: '/api/v1/audit-logs' },
      { method: 'POST', path: '/api/analyze', body: { datasetSummary: { filename: 'a.csv' } } },
      { method: 'POST', path: '/api/ask', body: { question: 'Total revenue?', context: {} } },
      { method: 'POST', path: '/api/dax-sql', body: { intent: 'Sum revenue', schemaContext: {} } },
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
    assert(
      badTokenRes.status === 401,
      'GET /api/v1/datasets rejects forged Bearer token with 401',
      `received HTTP ${badTokenRes.status}`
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
    });
    const serializedDlp = JSON.stringify(dlpResult.sanitized);
    assert(dlpResult.report.redactedCount >= 4, 'DLP redacts multiple PII/secret patterns', `count=${dlpResult.report.redactedCount}`);
    assert(!serializedDlp.includes('alice.smith@acme.com'), 'Raw email removed before AI egress');
    assert(!serializedDlp.includes('123-45-6789'), 'Raw SSN removed before AI egress');
    assert(!serializedDlp.includes('4111-2222-3333-4444'), 'Raw credit card removed before AI egress');
    assert(!serializedDlp.includes('sk-proj-abcdefghijklmnopqrstuvwxyz'), 'API secret removed before AI egress');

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
    // SUITE 7: Connector SSRF Protection & Adapter Honesty
    // -----------------------------------------------------------------------
    console.log('\n▶ SUITE 7: Connector SSRF Blocking & Adapter Honesty');
    assert(isPrivateOrBlockedIp('127.0.0.1'), 'Blocks IPv4 loopback 127.0.0.1');
    assert(isPrivateOrBlockedIp('169.254.169.254'), 'Blocks cloud metadata IP 169.254.169.254');
    assert(isPrivateOrBlockedIp('10.0.0.8'), 'Blocks RFC1918 10.0.0.0/8');
    assert(isPrivateOrBlockedIp('192.168.1.10'), 'Blocks RFC1918 192.168.0.0/16');
    assert(isPrivateOrBlockedIp('::1'), 'Blocks IPv6 loopback ::1');
    assert(!isPrivateOrBlockedIp('8.8.8.8'), 'Allows public IP 8.8.8.8');

    const mysqlProbe = await probeConnector({ type: 'MYSQL', host: 'example.com', port: 3306 });
    assert(mysqlProbe.status === 'NOT_IMPLEMENTED', 'Unsupported MYSQL adapter returns NOT_IMPLEMENTED');

    const sheetsProbe = await probeConnector({ type: 'GOOGLE_SHEETS' });
    assert(sheetsProbe.status === 'NOT_IMPLEMENTED', 'Unsupported GOOGLE_SHEETS adapter returns NOT_IMPLEMENTED');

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

    const insecureHttpProbe = await probeConnector({
      type: 'REST_API',
      endpointUrl: 'http://example.com/api',
    });
    assert(
      insecureHttpProbe.status === 'FAILED' && insecureHttpProbe.message.includes('https://'),
      'REST_API probe rejects plain HTTP URLs with explicit HTTPS-only error',
      `status=${insecureHttpProbe.status}, message=${insecureHttpProbe.message}`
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
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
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
