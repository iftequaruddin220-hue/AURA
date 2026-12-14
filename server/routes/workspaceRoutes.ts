import crypto from 'crypto';
import { Router } from 'express';
import { and, asc, desc, eq, inArray, lt, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, type DbTransaction, withTenantTransaction } from '../../src/db/index.ts';
import {
  auditLogs,
  connectors,
  dashboards,
  dashboardVersions,
  datasetChunks,
  datasets,
  historicalBaselines,
  invitations,
  jobs,
  savedInsights,
  workspaceMembers,
  workspaces,
} from '../../src/db/schema.ts';
import { getUserWorkspaceRole } from '../../src/db/users.ts';
import {
  buildNormalizedPersistedDataset,
  deserializeDatasetFromServer,
  MAX_DATASET_BYTE_SIZE,
  MAX_DATASET_ROW_COUNT,
  MAX_IN_MEMORY_DATASET_BYTES,
  MAX_WORKSPACE_STORAGE_BYTES,
  saveDatasetRequestSchema,
  type SaveDatasetRequestInput,
} from '../../src/lib/datasetPersistence.ts';
import { ROLE_PERMISSIONS } from '../../src/lib/rbacEngine.ts';
import type { UserRole } from '../../src/types.ts';
import { AuthRequest, hasMinimumRole, requireAuth } from '../middleware/auth.ts';
import {
  enforceSharedWorkspaceRateLimit,
  expressWorkspaceLimiter,
  limitConnectorProbeTraffic,
  limitPreAuthIpTraffic,
  limitWorkspaceApiTraffic,
} from '../middleware/rateLimit.ts';
import { recordServerAuditLog } from '../services/auditService.ts';
import { createWorkspaceInvitation, redeemWorkspaceInvitation } from '../services/invitationService.ts';
import { probeConnector } from '../services/connectorProbeService.ts';

export const workspaceRouter = Router();

// Pre-auth IP throttling runs BEFORE Firebase token verification to block unauthenticated/forged-token floods.
workspaceRouter.use(expressWorkspaceLimiter);
workspaceRouter.use(limitPreAuthIpTraffic);
workspaceRouter.use(requireAuth);
workspaceRouter.use(limitWorkspaceApiTraffic);
workspaceRouter.use(enforceSharedWorkspaceRateLimit);

const MAX_CHUNK_BYTE_SIZE = 1_500_000;
const MAX_CHUNKS_PER_PAGE = 16;
const ABANDONED_UPLOAD_TTL_MS = 2 * 60 * 60 * 1000;

function resolveQuotaLimit(envValue: string | undefined, fallback: number): number {
  const parsed = Number(envValue);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function resolveMaxDatasetByteSize(): number {
  return Math.min(MAX_DATASET_BYTE_SIZE, resolveQuotaLimit(process.env.MAX_DATASET_BYTE_SIZE, MAX_DATASET_BYTE_SIZE));
}

export function resolveMaxDatasetRowCount(): number {
  return Math.min(MAX_DATASET_ROW_COUNT, resolveQuotaLimit(process.env.MAX_DATASET_ROW_COUNT, MAX_DATASET_ROW_COUNT));
}

export function resolveMaxWorkspaceStorageBytes(): number {
  return Math.min(
    MAX_WORKSPACE_STORAGE_BYTES,
    resolveQuotaLimit(process.env.MAX_WORKSPACE_STORAGE_BYTES, MAX_WORKSPACE_STORAGE_BYTES)
  );
}

export function resolveMaxInMemoryDatasetBytes(): number {
  return Math.min(
    MAX_IN_MEMORY_DATASET_BYTES,
    resolveQuotaLimit(process.env.MAX_IN_MEMORY_DATASET_BYTES, MAX_IN_MEMORY_DATASET_BYTES)
  );
}

export function parsePagination(
  query: Record<string, unknown>,
  defaultLimit = 50,
  maxLimit = 100
): { limit: number; offset: number } {
  const rawLimit = typeof query.limit === 'string' ? Number(query.limit) : defaultLimit;
  const rawOffset = typeof query.offset === 'string' ? Number(query.offset) : 0;
  const limit =
    Number.isSafeInteger(rawLimit) && rawLimit > 0
      ? Math.min(rawLimit, maxLimit)
      : defaultLimit;
  const offset =
    Number.isSafeInteger(rawOffset) && rawOffset >= 0
      ? Math.min(rawOffset, 100_000)
      : 0;
  return { limit, offset };
}

export class WorkspaceQuotaExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceQuotaExceededError';
  }
}

export class DatasetLimitExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DatasetLimitExceededError';
  }
}

type DbQueryExecutor = Pick<typeof db, 'select'> | DbTransaction;

async function getWorkspaceUsedStorageBytes(
  executor: DbQueryExecutor,
  workspaceId: string,
  excludeDatasetId?: string
): Promise<number> {
  const inlineWhere = excludeDatasetId
    ? and(
        eq(datasets.workspaceId, workspaceId),
        eq(datasets.storageMode, 'INLINE_JSON'),
        ne(datasets.id, excludeDatasetId)
      )
    : and(eq(datasets.workspaceId, workspaceId), eq(datasets.storageMode, 'INLINE_JSON'));

  const chunkWhere = excludeDatasetId
    ? and(eq(datasetChunks.workspaceId, workspaceId), ne(datasetChunks.datasetId, excludeDatasetId))
    : eq(datasetChunks.workspaceId, workspaceId);

  const uploadingWhere = excludeDatasetId
    ? and(
        eq(datasets.workspaceId, workspaceId),
        eq(datasets.storageMode, 'CHUNKED_DB'),
        eq(datasets.uploadState, 'UPLOADING'),
        ne(datasets.id, excludeDatasetId)
      )
    : and(
        eq(datasets.workspaceId, workspaceId),
        eq(datasets.storageMode, 'CHUNKED_DB'),
        eq(datasets.uploadState, 'UPLOADING')
      );

  const [[inlineAgg], [chunkAgg], [uploadingAgg]] = await Promise.all([
    executor
      .select({ total: sql<number>`coalesce(sum(${datasets.expectedByteSize}), 0)::bigint` })
      .from(datasets)
      .where(inlineWhere),
    executor
      .select({ total: sql<number>`coalesce(sum(${datasetChunks.byteSize}), 0)::bigint` })
      .from(datasetChunks)
      .where(chunkWhere),
    executor
      .select({ total: sql<number>`coalesce(sum(${datasets.expectedByteSize}), 0)::bigint` })
      .from(datasets)
      .where(uploadingWhere),
  ]);

  return (
    Number(inlineAgg?.total ?? 0) +
    Math.max(Number(chunkAgg?.total ?? 0), Number(uploadingAgg?.total ?? 0))
  );
}

/**
 * Removes abandoned UPLOADING staged datasets older than maxAgeMs (cascades to dataset_chunks)
 * via SECURITY DEFINER helper compatible with FORCE ROW LEVEL SECURITY.
 */
export async function cleanupAbandonedUploads(maxAgeMs = ABANDONED_UPLOAD_TTL_MS): Promise<number> {
  const cutoff = new Date(Date.now() - Math.max(1000, maxAgeMs));
  const res = await db.execute(
    sql`SELECT public.aura_cleanup_abandoned_uploads(${cutoff.toISOString()}::timestamp) AS deleted_count`
  );
  const row = res.rows?.[0] as { deleted_count?: number | string } | undefined;
  return Number(row?.deleted_count ?? 0);
}

async function getUserWorkspaceRoleInTx(
  tx: DbTransaction,
  workspaceId: string,
  userUid: string
): Promise<UserRole | null> {
  const [ws] = await tx
    .select({ ownerUid: workspaces.ownerUid })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  if (!ws) return null;
  if (ws.ownerUid === userUid) return 'Owner';

  const [member] = await tx
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userUid, userUid)))
    .limit(1);

  return member?.role ? toUserRole(member.role) : null;
}

async function getAccessibleWorkspaceIds(userUid: string): Promise<string[]> {
  return withTenantTransaction(userUid, async (tx) => {
    const owned = await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.ownerUid, userUid));
    const memberOf = await tx
      .select({ workspaceId: workspaceMembers.workspaceId })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.userUid, userUid));
    return Array.from(new Set([...owned.map((w) => w.id), ...memberOf.map((m) => m.workspaceId)]));
  });
}

/**
 * Returns only workspace IDs where the user holds Admin or Owner privileges.
 */
async function getAdminWorkspaceIds(userUid: string): Promise<string[]> {
  return withTenantTransaction(userUid, async (tx) => {
    const owned = await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.ownerUid, userUid));
    const adminMemberships = await tx
      .select({ workspaceId: workspaceMembers.workspaceId, role: workspaceMembers.role })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.userUid, userUid));
    const eligibleMembers = adminMemberships
      .filter((m) => hasMinimumRole(m.role, 'Admin'))
      .map((m) => m.workspaceId);
    return Array.from(new Set([...owned.map((w) => w.id), ...eligibleMembers]));
  });
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function toUserRole(role: string | null | undefined): UserRole {
  if (role === 'Owner' || role === 'Admin' || role === 'Editor' || role === 'Analyst' || role === 'Viewer') {
    return role;
  }
  return 'Viewer';
}

// ---------------------------------------------------------------------------
// 1. Verified Identity & Per-Workspace Server-Issued Permissions
// ---------------------------------------------------------------------------
workspaceRouter.get('/auth/me', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const { userWorkspaces, memberships } = await withTenantTransaction(user.uid, async (tx) => {
      const owned = await tx
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(eq(workspaces.ownerUid, user.uid));
      const memberOf = await tx
        .select({ workspaceId: workspaceMembers.workspaceId })
        .from(workspaceMembers)
        .where(eq(workspaceMembers.userUid, user.uid));
      const wsIds = Array.from(new Set([...owned.map((w) => w.id), ...memberOf.map((m) => m.workspaceId)]));
      if (!wsIds.length) {
        return { userWorkspaces: [], memberships: [] };
      }
      const [wsRows, memberRows] = await Promise.all([
        tx.select().from(workspaces).where(inArray(workspaces.id, wsIds)),
        tx
          .select({
            workspaceId: workspaceMembers.workspaceId,
            role: workspaceMembers.role,
          })
          .from(workspaceMembers)
          .where(and(eq(workspaceMembers.userUid, user.uid), inArray(workspaceMembers.workspaceId, wsIds))),
      ]);
      return { userWorkspaces: wsRows, memberships: memberRows };
    });

    const membershipMap = new Map<string, UserRole>();
    for (const m of memberships) {
      membershipMap.set(m.workspaceId, toUserRole(m.role));
    }

    const enrichedWorkspaces = userWorkspaces.map((w) => {
      const wsRole: UserRole = w.ownerUid === user.uid ? 'Owner' : membershipMap.get(w.id) ?? 'Viewer';
      return {
        id: w.id,
        name: w.name,
        slug: w.slug,
        description: w.description,
        isOwner: w.ownerUid === user.uid,
        role: wsRole,
        permissions: ROLE_PERMISSIONS[wsRole] || ROLE_PERMISSIONS.Viewer,
        createdAt: w.createdAt.toISOString(),
      };
    });

    const requestedWsId = typeof req.query.workspaceId === 'string' ? req.query.workspaceId : null;
    const activeWorkspace =
      (requestedWsId && enrichedWorkspaces.find((w) => w.id === requestedWsId)) ||
      enrichedWorkspaces.find((w) => w.id === user.defaultWorkspaceId) ||
      enrichedWorkspaces[0];

    const effectiveRole: UserRole = activeWorkspace?.role ?? 'Viewer';
    const effectivePermissions = activeWorkspace?.permissions ?? ROLE_PERMISSIONS.Viewer;

    res.json({
      user: {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        role: effectiveRole,
        globalRole: toUserRole(user.role),
        defaultWorkspaceId: user.defaultWorkspaceId,
      },
      permissions: effectivePermissions,
      workspaces: enrichedWorkspaces,
    });
  } catch (error) {
    console.error('Failed to load authenticated profile:', error);
    res.status(500).json({ error: 'Failed to load authenticated user context.' });
  }
});

// ---------------------------------------------------------------------------
// 2. Workspaces (Tenant-Isolated, Transactional)
// ---------------------------------------------------------------------------
const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(400).optional().default(''),
});

workspaceRouter.get('/workspaces', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const list = await withTenantTransaction(user.uid, async (tx) =>
      tx.select().from(workspaces)
    );
    res.json({ workspaces: list });
  } catch (error) {
    console.error('Failed to list workspaces:', error);
    res.status(500).json({ error: 'Failed to list workspaces.' });
  }
});

workspaceRouter.post('/workspaces', async (req: AuthRequest, res) => {
  const parsed = createWorkspaceSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Valid workspace name is required.' });
  }
  const user = req.authUser!;
  const id = `ws-${crypto.randomBytes(6).toString('hex')}`;
  const slug = parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50) || id;

  const maxWorkspaces = resolveQuotaLimit(process.env.MAX_WORKSPACES_PER_USER, 20);

  try {
    const created = await withTenantTransaction(user.uid, async (tx) => {
      const [{ count }] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(workspaces)
        .where(eq(workspaces.ownerUid, user.uid));

      if (count >= maxWorkspaces) {
        throw new WorkspaceQuotaExceededError(
          `Workspace limit reached (maximum ${maxWorkspaces} owned workspaces per account).`
        );
      }

      const [ws] = await tx
        .insert(workspaces)
        .values({
          id,
          ownerUid: user.uid,
          name: parsed.data.name,
          slug,
          description: parsed.data.description,
        })
        .returning();

      await tx.insert(workspaceMembers).values({
        workspaceId: id,
        userUid: user.uid,
        role: 'Owner',
      });

      await recordServerAuditLog(
        {
          workspaceId: id,
          actorUid: user.uid,
          actorEmail: user.email,
          actorRole: 'Owner',
          action: 'CREATE_WORKSPACE',
          targetType: 'WORKSPACE',
          targetId: id,
          details: `Created tenant workspace "${parsed.data.name}".`,
        },
        { tx, required: true }
      );

      return ws;
    });

    res.status(201).json({
      workspace: {
        ...created,
        isOwner: true,
        role: 'Owner',
        permissions: ROLE_PERMISSIONS.Owner,
      },
    });
  } catch (error) {
    if (error instanceof WorkspaceQuotaExceededError) {
      return res.status(429).json({ code: 'WORKSPACE_QUOTA_EXCEEDED', error: error.message });
    }
    console.error('Failed to create workspace:', error);
    res.status(500).json({ error: 'Failed to create workspace.' });
  }
});

// ---------------------------------------------------------------------------
// 3. Datasets (PostgreSQL Authoritative, Versioned Contract, Atomic Tenant Writes)
// ---------------------------------------------------------------------------
const saveDatasetChunkSchema = z.object({
  workspaceId: z.string().trim().min(1).max(120).optional(),
  chunkIndex: z.number().int().min(0).max(500),
  rows: z.array(z.record(z.string(), z.unknown())).max(5000),
  chunkHash: z.string().trim().regex(/^[a-f0-9]{64}$/i).optional(),
});

const finalizeDatasetSchema = z.object({
  checksum: z.string().trim().regex(/^[a-f0-9]{64}$/i).optional(),
});

export class CrossTenantWriteConflictError extends Error {
  constructor(resourceType: 'DATASET' | 'DASHBOARD') {
    super(`Forbidden: cannot overwrite ${resourceType.toLowerCase()} in another tenant workspace.`);
    this.name = 'CrossTenantWriteConflictError';
  }
}

/**
 * Atomic workspace-scoped dataset write: eliminates TOCTOU cross-workspace overwrite races.
 * Uses server-issued IDs for new records, or atomic UPDATE WHERE (id, workspace_id) + INSERT ON CONFLICT DO NOTHING.
 */
export async function upsertWorkspaceDatasetAtomic(params: {
  parsed: SaveDatasetRequestInput;
  workspaceId: string;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
}) {
  const { parsed, workspaceId, actorUid, actorEmail, actorRole } = params;
  const suppliedId = parsed.id?.trim();
  const datasetId = suppliedId || `ds-${crypto.randomBytes(8).toString('hex')}`;

  const effectiveRowCount =
    parsed.storageMode === 'CHUNKED_DB' && parsed.totalRowCount !== undefined
      ? parsed.totalRowCount
      : parsed.cleanedRows.length;

  const maxDatasetBytes = resolveMaxDatasetByteSize();
  const maxDatasetRows = resolveMaxDatasetRowCount();
  const maxWorkspaceStorageBytes = resolveMaxWorkspaceStorageBytes();

  if (effectiveRowCount > maxDatasetRows) {
    throw new DatasetLimitExceededError(
      `Dataset row count (${effectiveRowCount}) exceeds the maximum limit (${maxDatasetRows} rows).`
    );
  }

  const normalizedPayload = buildNormalizedPersistedDataset(datasetId, parsed, effectiveRowCount);
  const serializedInline = JSON.stringify(normalizedPayload);
  const inlineByteSize = Buffer.byteLength(serializedInline, 'utf8');
  const isChunked = parsed.storageMode === 'CHUNKED_DB';
  const initialUploadState = isChunked ? 'UPLOADING' : 'READY';
  const expectedByteSize = isChunked ? parsed.expectedByteSize : inlineByteSize;
  const reservedDatasetBytes = Math.max(inlineByteSize, expectedByteSize);

  if (reservedDatasetBytes > maxDatasetBytes) {
    throw new DatasetLimitExceededError(
      `Dataset size (${reservedDatasetBytes} bytes) exceeds the maximum dataset limit (${maxDatasetBytes} bytes).`
    );
  }

  const finalChecksum = isChunked ? parsed.checksum ?? null : sha256Hex(serializedInline);
  const now = new Date();

  await withTenantTransaction(actorUid, async (tx) => {
    // Global lock order: workspaces -> datasets, serializing concurrent storage quota checks.
    const [lockedWs] = await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .for('update')
      .limit(1);
    if (!lockedWs) {
      throw new CrossTenantWriteConflictError('DATASET');
    }

    const updateValues = {
      filename: parsed.filename,
      rowCount: effectiveRowCount,
      columnCount: parsed.columnProfiles.length,
      storageMode: parsed.storageMode,
      uploadState: initialUploadState,
      chunkCount: 0,
      expectedChunkCount: isChunked ? parsed.chunkCount : 0,
      expectedRowCount: effectiveRowCount,
      expectedByteSize,
      checksum: finalChecksum,
      schemaJson: parsed.columnProfiles,
      payloadJson: normalizedPayload,
      updatedAt: now,
    };

    const insertValues = {
      id: datasetId,
      workspaceId,
      ownerUid: actorUid,
      ...updateValues,
    };

    const maxDatasetsPerWorkspace = resolveQuotaLimit(process.env.MAX_DATASETS_PER_WORKSPACE, 50);
    const usedStorageBytes = await getWorkspaceUsedStorageBytes(tx, workspaceId, datasetId);
    if (usedStorageBytes + reservedDatasetBytes > maxWorkspaceStorageBytes) {
      throw new WorkspaceQuotaExceededError(
        `Workspace storage quota exceeded (limit ${maxWorkspaceStorageBytes} bytes). Delete unused datasets before uploading.`
      );
    }

    if (suppliedId) {
      // Step 1: Atomic workspace-scoped UPDATE (only matches if owned by caller's workspace)
      const updated = await tx
        .update(datasets)
        .set(updateValues)
        .where(and(eq(datasets.id, datasetId), eq(datasets.workspaceId, workspaceId)))
        .returning({ id: datasets.id });

      if (updated.length === 0) {
        const [{ count }] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(datasets)
          .where(eq(datasets.workspaceId, workspaceId));

        if (count >= maxDatasetsPerWorkspace) {
          throw new WorkspaceQuotaExceededError(
            `Workspace dataset limit reached (maximum ${maxDatasetsPerWorkspace} datasets per workspace).`
          );
        }

        // Step 2: Atomic INSERT with conflict guard — if another workspace already holds `id`, DO NOTHING
        const inserted = await tx
          .insert(datasets)
          .values(insertValues)
          .onConflictDoNothing({ target: datasets.id })
          .returning({ id: datasets.id });

        if (inserted.length === 0) {
          throw new CrossTenantWriteConflictError('DATASET');
        }
      }
    } else {
      const [{ count }] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(datasets)
        .where(eq(datasets.workspaceId, workspaceId));

      if (count >= maxDatasetsPerWorkspace) {
        throw new WorkspaceQuotaExceededError(
          `Workspace dataset limit reached (maximum ${maxDatasetsPerWorkspace} datasets per workspace).`
        );
      }

      await tx.insert(datasets).values(insertValues);
    }

    if (isChunked) {
      await tx
        .delete(datasetChunks)
        .where(and(eq(datasetChunks.datasetId, datasetId), eq(datasetChunks.workspaceId, workspaceId)));
    }

    if (!isChunked) {
      await recordServerAuditLog(
        {
          workspaceId,
          actorUid,
          actorEmail,
          actorRole,
          action: 'SAVE_DATASET',
          targetType: 'DATASET',
          targetId: datasetId,
          details: `Saved dataset "${parsed.filename}" (${effectiveRowCount} rows, mode=INLINE_JSON, bytes=${inlineByteSize}, schemaVersion=1).`,
        },
        { tx, required: true }
      );
    }
  });

  return {
    id: datasetId,
    workspaceId,
    storageMode: parsed.storageMode,
    uploadState: initialUploadState,
    status: isChunked ? 'STAGING' : 'SAVED',
    updatedAt: now.toISOString(),
  };
}

workspaceRouter.get('/datasets', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const wsIds = await getAccessibleWorkspaceIds(user.uid);
    const { limit, offset } = parsePagination(req.query as Record<string, unknown>, 50, 100);
    if (!wsIds.length) {
      return res.json({ datasets: [], pagination: { limit, offset, count: 0, hasMore: false } });
    }

    const requestedWs = typeof req.query.workspaceId === 'string' ? req.query.workspaceId : null;
    if (requestedWs && !wsIds.includes(requestedWs)) {
      return res.status(403).json({ error: 'Forbidden: cross-tenant workspace access denied.' });
    }

    const filterIds = requestedWs ? [requestedWs] : wsIds;
    const rows = await withTenantTransaction(user.uid, async (tx) =>
      tx
        .select({
          id: datasets.id,
          workspaceId: datasets.workspaceId,
          ownerUid: datasets.ownerUid,
          filename: datasets.filename,
          rowCount: datasets.rowCount,
          columnCount: datasets.columnCount,
          storageMode: datasets.storageMode,
          uploadState: datasets.uploadState,
          chunkCount: datasets.chunkCount,
          expectedByteSize: datasets.expectedByteSize,
          checksum: datasets.checksum,
          updatedAt: datasets.updatedAt,
        })
        .from(datasets)
        .where(and(inArray(datasets.workspaceId, filterIds), eq(datasets.uploadState, 'READY')))
        .orderBy(desc(datasets.updatedAt))
        .limit(limit + 1)
        .offset(offset)
    );

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    res.json({ datasets: page, pagination: { limit, offset, count: page.length, hasMore } });
  } catch (error) {
    console.error('Failed to list datasets:', error);
    res.status(500).json({ error: 'Failed to load datasets.' });
  }
});

workspaceRouter.get('/datasets/:id', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const includeRows = req.query.includeRows !== 'false';
    const maxInMemoryBytes = resolveMaxInMemoryDatasetBytes();

    const payload = await withTenantTransaction(user.uid, async (tx) => {
      const [record] = await tx
        .select()
        .from(datasets)
        .where(eq(datasets.id, req.params.id))
        .limit(1);

      if (!record) return { kind: 'NOT_FOUND' as const };

      const role = await getUserWorkspaceRoleInTx(tx, record.workspaceId, user.uid);
      if (!role) return { kind: 'FORBIDDEN' as const, record };

      if (record.uploadState !== 'READY') {
        return { kind: 'NOT_READY' as const, uploadState: record.uploadState };
      }

      if (!includeRows) {
        const restoredMeta = deserializeDatasetFromServer(record.payloadJson, {
          id: record.id,
          reassembledRows: [],
        });
        if (!restoredMeta) return { kind: 'CORRUPT' as const };
        return {
          kind: 'OK' as const,
          body: {
            ...restoredMeta,
            storageMode: record.storageMode,
            chunkCount: record.chunkCount,
            totalRowCount: record.rowCount,
            rowsPaginated: record.storageMode === 'CHUNKED_DB',
          },
        };
      }

      if (record.storageMode === 'CHUNKED_DB') {
        const [chunkSizeCheck] = await tx
          .select({ totalBytes: sql<number>`coalesce(sum(${datasetChunks.byteSize}), 0)::bigint` })
          .from(datasetChunks)
          .where(and(eq(datasetChunks.datasetId, record.id), eq(datasetChunks.workspaceId, record.workspaceId)));

        const totalChunkBytes = Number(chunkSizeCheck?.totalBytes ?? 0);
        if (totalChunkBytes > maxInMemoryBytes) {
          return {
            kind: 'TOO_LARGE_CHUNKED' as const,
            record,
            totalBytes: totalChunkBytes,
          };
        }

        const chunks = await tx
          .select({ rowsJson: datasetChunks.rowsJson })
          .from(datasetChunks)
          .where(and(eq(datasetChunks.datasetId, record.id), eq(datasetChunks.workspaceId, record.workspaceId)))
          .orderBy(asc(datasetChunks.chunkIndex));

        const reassembledRows = chunks.flatMap((c) => (Array.isArray(c.rowsJson) ? c.rowsJson : []));
        const restored = deserializeDatasetFromServer(record.payloadJson, {
          id: record.id,
          reassembledRows,
        });
        if (!restored) return { kind: 'CORRUPT' as const };

        const responseBytes = Buffer.byteLength(JSON.stringify(restored), 'utf8');
        if (responseBytes > maxInMemoryBytes) {
          return {
            kind: 'TOO_LARGE_CHUNKED' as const,
            record,
            totalBytes: responseBytes,
          };
        }

        return { kind: 'OK' as const, body: restored };
      }

      const restored = deserializeDatasetFromServer(record.payloadJson, { id: record.id });
      if (!restored) return { kind: 'CORRUPT' as const };

      const inlineResponseBytes = Math.max(
        Number(record.expectedByteSize || 0),
        Buffer.byteLength(JSON.stringify(restored), 'utf8')
      );
      if (inlineResponseBytes > maxInMemoryBytes) {
        return {
          kind: 'TOO_LARGE_INLINE' as const,
          record,
          totalBytes: inlineResponseBytes,
        };
      }

      return { kind: 'OK' as const, body: restored };
    });

    if (payload.kind === 'NOT_FOUND') {
      return res.status(404).json({ error: 'Dataset not found.' });
    }
    if (payload.kind === 'FORBIDDEN') {
      return res.status(403).json({ error: 'Forbidden: dataset belongs to another tenant workspace.' });
    }
    if (payload.kind === 'NOT_READY') {
      return res.status(409).json({
        error: `Dataset is not ready for reading (uploadState=${payload.uploadState}).`,
        uploadState: payload.uploadState,
      });
    }
    if (payload.kind === 'TOO_LARGE_CHUNKED') {
      return res.status(413).json({
        code: 'USE_PAGINATED_CHUNKS',
        error: `Dataset size (${payload.totalBytes} bytes) exceeds single-response memory cap (${maxInMemoryBytes} bytes). Fetch pages via /api/v1/datasets/${payload.record.id}/chunks.`,
        chunkEndpoint: `/api/v1/datasets/${payload.record.id}/chunks`,
        chunkCount: payload.record.chunkCount,
        totalRowCount: payload.record.rowCount,
      });
    }
    if (payload.kind === 'TOO_LARGE_INLINE') {
      return res.status(413).json({
        code: 'RESPONSE_LIMIT_EXCEEDED',
        error: `Dataset size (${payload.totalBytes} bytes) exceeds single-response memory cap (${maxInMemoryBytes} bytes). Re-save as CHUNKED_DB or pass ?includeRows=false for metadata.`,
        maxBytes: maxInMemoryBytes,
        totalRowCount: payload.record.rowCount,
      });
    }
    if (payload.kind === 'CORRUPT') {
      return res.status(500).json({ error: 'Stored dataset payload could not be restored.' });
    }

    res.json(payload.body);
  } catch (error) {
    console.error('Failed to fetch dataset:', error);
    res.status(500).json({ error: 'Failed to load dataset.' });
  }
});

workspaceRouter.get('/datasets/:id/chunks', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const rawOffset = typeof req.query.chunkOffset === 'string' ? Number(req.query.chunkOffset) : 0;
    const rawLimit = typeof req.query.chunkLimit === 'string' ? Number(req.query.chunkLimit) : 10;
    const chunkOffset = Number.isSafeInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;
    const chunkLimit =
      Number.isSafeInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, MAX_CHUNKS_PER_PAGE) : 10;
    const maxPageBytes = resolveMaxInMemoryDatasetBytes();

    const result = await withTenantTransaction(user.uid, async (tx) => {
      const [record] = await tx
        .select({
          id: datasets.id,
          workspaceId: datasets.workspaceId,
          uploadState: datasets.uploadState,
          chunkCount: datasets.chunkCount,
        })
        .from(datasets)
        .where(eq(datasets.id, req.params.id))
        .limit(1);

      if (!record) return { kind: 'NOT_FOUND' as const };

      const role = await getUserWorkspaceRoleInTx(tx, record.workspaceId, user.uid);
      if (!role) return { kind: 'FORBIDDEN' as const };
      if (record.uploadState !== 'READY') {
        return { kind: 'NOT_READY' as const, uploadState: record.uploadState };
      }

      const rows = await tx
        .select({
          chunkIndex: datasetChunks.chunkIndex,
          rowCount: datasetChunks.rowCount,
          byteSize: datasetChunks.byteSize,
          rowsJson: datasetChunks.rowsJson,
        })
        .from(datasetChunks)
        .where(and(eq(datasetChunks.datasetId, record.id), eq(datasetChunks.workspaceId, record.workspaceId)))
        .orderBy(asc(datasetChunks.chunkIndex))
        .limit(chunkLimit + 1)
        .offset(chunkOffset);

      const page: typeof rows = [];
      let pageBytes = 0;
      for (const row of rows) {
        if (page.length >= chunkLimit) break;
        const measuredBytes =
          row.byteSize > 0 ? row.byteSize : Buffer.byteLength(JSON.stringify(row.rowsJson ?? []), 'utf8');
        if (page.length > 0 && pageBytes + measuredBytes > maxPageBytes) {
          break;
        }
        page.push(row);
        pageBytes += measuredBytes;
      }

      const hasMore = rows.length > page.length;
      return {
        kind: 'OK' as const,
        body: {
          datasetId: record.id,
          totalChunks: record.chunkCount,
          chunkOffset,
          chunkLimit,
          hasMore,
          chunks: page.map((c) => ({
            chunkIndex: c.chunkIndex,
            rowCount: c.rowCount,
            byteSize: c.byteSize,
            rows: Array.isArray(c.rowsJson) ? c.rowsJson : [],
          })),
        },
      };
    });

    if (result.kind === 'NOT_FOUND') {
      return res.status(404).json({ error: 'Dataset not found.' });
    }
    if (result.kind === 'FORBIDDEN') {
      return res.status(403).json({ error: 'Forbidden: dataset belongs to another tenant workspace.' });
    }
    if (result.kind === 'NOT_READY') {
      return res.status(409).json({
        error: `Dataset chunks are not ready for reading (uploadState=${result.uploadState}).`,
      });
    }

    res.json(result.body);
  } catch (error) {
    console.error('Failed to stream dataset chunks:', error);
    res.status(500).json({ error: 'Failed to load dataset chunks.' });
  }
});

workspaceRouter.post('/datasets', async (req: AuthRequest, res) => {
  const parsed = saveDatasetRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid dataset payload.',
      details: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.') || 'body'}: ${i.message}`),
    });
  }

  if (parsed.data.storageMode === 'CHUNKED_DB' && parsed.data.chunkCount < 1) {
    return res.status(400).json({ error: 'CHUNKED_DB uploads require expected chunkCount >= 1.' });
  }

  const user = req.authUser!;
  const targetWorkspaceId = parsed.data.workspaceId || user.defaultWorkspaceId;

  try {
    const role = await getUserWorkspaceRole(targetWorkspaceId, user.uid);
    if (!role || !hasMinimumRole(role, 'Analyst')) {
      return res.status(403).json({ error: 'Forbidden: Analyst role or higher required to save datasets.' });
    }

    const result = await upsertWorkspaceDatasetAtomic({
      parsed: parsed.data,
      workspaceId: targetWorkspaceId,
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: role,
    });

    res.status(201).json(result);
  } catch (error) {
    if (error instanceof CrossTenantWriteConflictError) {
      return res.status(403).json({ error: error.message });
    }
    if (error instanceof DatasetLimitExceededError) {
      return res.status(413).json({ code: 'DATASET_LIMIT_EXCEEDED', error: error.message });
    }
    if (error instanceof WorkspaceQuotaExceededError) {
      return res.status(429).json({ code: 'DATASET_QUOTA_EXCEEDED', error: error.message });
    }
    console.error('Failed to persist dataset:', error);
    res.status(500).json({ error: 'Failed to save dataset.' });
  }
});

export type SaveChunkLockedResult =
  | { status: 404; body: { error: string } }
  | { status: 403; body: { error: string } }
  | { status: 409; body: { error: string } }
  | { status: 400; body: { error: string } }
  | { status: 413; body: { error: string } }
  | { status: 422; body: { error: string } }
  | { status: 429; body: { error: string } }
  | {
      status: 200 | 201;
      body: {
        datasetId: string;
        chunkIndex: number;
        rowCount: number;
        byteSize: number;
        chunkHash: string;
        status: 'CHUNK_SAVED' | 'CHUNK_ALREADY_SAVED';
      };
    };

/**
 * Row-locked transactional chunk insertion: acquires SELECT ... FOR UPDATE on the parent dataset
 * row before checking uploadState, enforcing cumulative byte/row/workspace quotas, and inserting the chunk.
 */
export async function saveDatasetChunkLocked(params: {
  datasetId: string;
  actorUid: string;
  chunkIndex: number;
  rows: Record<string, unknown>[];
  chunkHash?: string;
}): Promise<SaveChunkLockedResult> {
  if (params.rows.length > 5000) {
    return { status: 413, body: { error: 'Chunk row count exceeds maximum 5,000 rows per chunk.' } };
  }

  const serializedRows = JSON.stringify(params.rows);
  const byteSize = Buffer.byteLength(serializedRows, 'utf8');
  if (byteSize > MAX_CHUNK_BYTE_SIZE) {
    return {
      status: 413,
      body: { error: `Chunk exceeds maximum UTF-8 byte size (${MAX_CHUNK_BYTE_SIZE} bytes).` },
    };
  }

  const computedHash = sha256Hex(serializedRows);
  if (params.chunkHash && params.chunkHash.toLowerCase() !== computedHash) {
    return { status: 422, body: { error: 'Chunk SHA-256 checksum mismatch.' } };
  }

  const maxDatasetBytes = resolveMaxDatasetByteSize();
  const maxDatasetRows = resolveMaxDatasetRowCount();
  const maxWorkspaceStorageBytes = resolveMaxWorkspaceStorageBytes();

  return withTenantTransaction(params.actorUid, async (tx) => {
    const [dsMeta] = await tx
      .select({ workspaceId: datasets.workspaceId })
      .from(datasets)
      .where(eq(datasets.id, params.datasetId))
      .limit(1);

    if (!dsMeta) return { status: 404, body: { error: 'Dataset not found.' } };

    // Global lock order: workspaces -> datasets, serializing concurrent quota reservations.
    await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.id, dsMeta.workspaceId))
      .for('update')
      .limit(1);

    const [record] = await tx
      .select()
      .from(datasets)
      .where(eq(datasets.id, params.datasetId))
      .for('update')
      .limit(1);

    if (!record) return { status: 404, body: { error: 'Dataset not found.' } };

    const role = await getUserWorkspaceRoleInTx(tx, record.workspaceId, params.actorUid);
    if (!role || !hasMinimumRole(role, 'Analyst')) {
      return {
        status: 403,
        body: { error: 'Forbidden: Analyst role or higher required to upload dataset chunks.' },
      };
    }

    if (record.storageMode !== 'CHUNKED_DB' || record.uploadState !== 'UPLOADING') {
      return {
        status: 409,
        body: {
          error: `Dataset is not accepting chunk uploads (storageMode=${record.storageMode}, uploadState=${record.uploadState}).`,
        },
      };
    }

    if (params.chunkIndex < 0 || params.chunkIndex >= record.expectedChunkCount) {
      return {
        status: 400,
        body: {
          error: `chunkIndex ${params.chunkIndex} out of range (expected 0..${Math.max(0, record.expectedChunkCount - 1)}).`,
        },
      };
    }

    const [existingChunk] = await tx
      .select({ chunkHash: datasetChunks.chunkHash, rowCount: datasetChunks.rowCount })
      .from(datasetChunks)
      .where(and(eq(datasetChunks.datasetId, record.id), eq(datasetChunks.chunkIndex, params.chunkIndex)))
      .limit(1);

    if (existingChunk) {
      if (existingChunk.chunkHash === computedHash) {
        return {
          status: 200,
          body: {
            datasetId: record.id,
            chunkIndex: params.chunkIndex,
            rowCount: existingChunk.rowCount,
            byteSize,
            chunkHash: computedHash,
            status: 'CHUNK_ALREADY_SAVED',
          },
        };
      }
      return {
        status: 409,
        body: {
          error: `Chunk ${params.chunkIndex} already exists with different content. Restart upload to replace dataset.`,
        },
      };
    }

    const [existingTotals] = await tx
      .select({
        totalBytes: sql<number>`coalesce(sum(${datasetChunks.byteSize}), 0)::bigint`,
        totalRows: sql<number>`coalesce(sum(${datasetChunks.rowCount}), 0)::bigint`,
      })
      .from(datasetChunks)
      .where(eq(datasetChunks.datasetId, record.id));

    const cumulativeBytes = Number(existingTotals?.totalBytes ?? 0) + byteSize;
    const cumulativeRows = Number(existingTotals?.totalRows ?? 0) + params.rows.length;

    if (cumulativeBytes > maxDatasetBytes) {
      return {
        status: 413,
        body: {
          error: `Dataset aggregate byte size (${cumulativeBytes} bytes) exceeds maximum limit (${maxDatasetBytes} bytes).`,
        },
      };
    }

    if (record.expectedByteSize > 0 && cumulativeBytes > record.expectedByteSize) {
      return {
        status: 413,
        body: {
          error: `Cumulative chunk bytes (${cumulativeBytes}) exceed declared expectedByteSize (${record.expectedByteSize}).`,
        },
      };
    }

    if (cumulativeRows > maxDatasetRows) {
      return {
        status: 413,
        body: {
          error: `Dataset aggregate row count (${cumulativeRows}) exceeds maximum limit (${maxDatasetRows} rows).`,
        },
      };
    }

    if (record.expectedRowCount > 0 && cumulativeRows > record.expectedRowCount) {
      return {
        status: 422,
        body: {
          error: `Cumulative chunk rows (${cumulativeRows}) exceed declared expectedRowCount (${record.expectedRowCount}).`,
        },
      };
    }

    const usedExcludingThis = await getWorkspaceUsedStorageBytes(tx, record.workspaceId, record.id);
    if (usedExcludingThis + cumulativeBytes > maxWorkspaceStorageBytes) {
      return {
        status: 429,
        body: {
          error: `Workspace storage byte quota exceeded (limit ${maxWorkspaceStorageBytes} bytes).`,
        },
      };
    }

    await tx.insert(datasetChunks).values({
      datasetId: record.id,
      workspaceId: record.workspaceId,
      chunkIndex: params.chunkIndex,
      rowCount: params.rows.length,
      byteSize,
      chunkHash: computedHash,
      rowsJson: params.rows,
    });

    return {
      status: 201,
      body: {
        datasetId: record.id,
        chunkIndex: params.chunkIndex,
        rowCount: params.rows.length,
        byteSize,
        chunkHash: computedHash,
        status: 'CHUNK_SAVED',
      },
    };
  });
}

export type FinalizeDatasetLockedResult =
  | { status: 404; body: { error: string } }
  | { status: 403; body: { error: string } }
  | { status: 409; body: { error: string; uploadState: string } }
  | { status: 422; body: { error: string; uploadState: 'FAILED'; details: string[] } }
  | {
      status: 200;
      body: {
        id: string;
        workspaceId: string;
        uploadState: string;
        chunkCount?: number;
        rowCount?: number;
        checksum?: string | null;
        status: 'READY';
      };
    };

/**
 * Row-locked transactional dataset finalization: acquires SELECT ... FOR UPDATE on the parent
 * dataset row before validating cumulative chunks, byte/row/workspace limits, and transitioning to READY/FAILED.
 */
export async function finalizeDatasetUploadLocked(params: {
  datasetId: string;
  actorUid: string;
  actorEmail: string;
  checksum?: string;
}): Promise<FinalizeDatasetLockedResult> {
  const maxDatasetBytes = resolveMaxDatasetByteSize();
  const maxDatasetRows = resolveMaxDatasetRowCount();
  const maxWorkspaceStorageBytes = resolveMaxWorkspaceStorageBytes();

  return withTenantTransaction(params.actorUid, async (tx) => {
    const [dsMeta] = await tx
      .select({ workspaceId: datasets.workspaceId })
      .from(datasets)
      .where(eq(datasets.id, params.datasetId))
      .limit(1);

    if (!dsMeta) return { status: 404, body: { error: 'Dataset not found.' } };

    // Global lock order: workspaces -> datasets.
    await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.id, dsMeta.workspaceId))
      .for('update')
      .limit(1);

    const [record] = await tx
      .select()
      .from(datasets)
      .where(eq(datasets.id, params.datasetId))
      .for('update')
      .limit(1);

    if (!record) return { status: 404, body: { error: 'Dataset not found.' } };

    const role = await getUserWorkspaceRoleInTx(tx, record.workspaceId, params.actorUid);
    if (!role || !hasMinimumRole(role, 'Analyst')) {
      return {
        status: 403,
        body: { error: 'Forbidden: Analyst role or higher required to finalize datasets.' },
      };
    }

    if (record.storageMode !== 'CHUNKED_DB') {
      return {
        status: 200,
        body: {
          id: record.id,
          workspaceId: record.workspaceId,
          uploadState: record.uploadState,
          status: 'READY',
        },
      };
    }

    if (record.uploadState === 'READY') {
      return {
        status: 200,
        body: {
          id: record.id,
          workspaceId: record.workspaceId,
          uploadState: 'READY',
          chunkCount: record.chunkCount,
          rowCount: record.rowCount,
          checksum: record.checksum,
          status: 'READY',
        },
      };
    }

    if (record.uploadState !== 'UPLOADING') {
      return {
        status: 409,
        body: {
          error: `Dataset cannot be finalized from state ${record.uploadState}.`,
          uploadState: record.uploadState,
        },
      };
    }

    const chunks = await tx
      .select({
        chunkIndex: datasetChunks.chunkIndex,
        rowCount: datasetChunks.rowCount,
        byteSize: datasetChunks.byteSize,
        chunkHash: datasetChunks.chunkHash,
      })
      .from(datasetChunks)
      .where(eq(datasetChunks.datasetId, record.id))
      .orderBy(asc(datasetChunks.chunkIndex));

    const errors: string[] = [];
    if (chunks.length !== record.expectedChunkCount) {
      errors.push(`Expected ${record.expectedChunkCount} chunks but received ${chunks.length}.`);
    }
    for (let i = 0; i < chunks.length; i++) {
      if (chunks[i].chunkIndex !== i) {
        errors.push(`Missing or out-of-order chunk index ${i}.`);
        break;
      }
    }

    const actualRows = chunks.reduce((sum, c) => sum + c.rowCount, 0);
    if (actualRows !== record.expectedRowCount) {
      errors.push(`Expected ${record.expectedRowCount} total rows across chunks but found ${actualRows}.`);
    }
    if (actualRows > maxDatasetRows) {
      errors.push(`Total rows (${actualRows}) exceeded maximum dataset row limit (${maxDatasetRows}).`);
    }

    const totalBytes = chunks.reduce((sum, c) => sum + c.byteSize, 0);
    if (totalBytes > maxDatasetBytes) {
      errors.push(`Total dataset bytes (${totalBytes}) exceeded maximum dataset limit (${maxDatasetBytes}).`);
    }
    if (record.expectedByteSize > 0 && totalBytes > record.expectedByteSize) {
      errors.push(
        `Cumulative chunk bytes (${totalBytes}) exceeded declared expectedByteSize (${record.expectedByteSize}).`
      );
    }

    const usedExcludingThis = await getWorkspaceUsedStorageBytes(tx, record.workspaceId, record.id);
    if (usedExcludingThis + totalBytes > maxWorkspaceStorageBytes) {
      errors.push(
        `Workspace storage quota exceeded (${usedExcludingThis + totalBytes} > ${maxWorkspaceStorageBytes} bytes).`
      );
    }

    const manifestChecksum = sha256Hex(chunks.map((c) => c.chunkHash || '').join('\n'));
    const expectedChecksum = (params.checksum || record.checksum || '').trim().toLowerCase();
    if (expectedChecksum && expectedChecksum !== manifestChecksum) {
      errors.push('Final dataset manifest checksum did not match uploaded chunks.');
    }

    if (errors.length > 0) {
      await tx
        .update(datasets)
        .set({ uploadState: 'FAILED', updatedAt: new Date() })
        .where(eq(datasets.id, record.id));
      return {
        status: 422,
        body: {
          error: 'Dataset upload finalization failed verification.',
          uploadState: 'FAILED',
          details: errors,
        },
      };
    }

    await tx
      .update(datasets)
      .set({
        uploadState: 'READY',
        chunkCount: chunks.length,
        rowCount: actualRows,
        expectedByteSize: totalBytes,
        checksum: manifestChecksum,
        updatedAt: new Date(),
      })
      .where(eq(datasets.id, record.id));

    await recordServerAuditLog(
      {
        workspaceId: record.workspaceId,
        actorUid: params.actorUid,
        actorEmail: params.actorEmail,
        actorRole: role,
        action: 'FINALIZE_DATASET',
        targetType: 'DATASET',
        targetId: record.id,
        details: `Finalized chunked dataset "${record.filename}" (${actualRows} rows, ${chunks.length} chunks, ${totalBytes} bytes).`,
      },
      { tx, required: true }
    );

    return {
      status: 200,
      body: {
        id: record.id,
        workspaceId: record.workspaceId,
        uploadState: 'READY',
        chunkCount: chunks.length,
        rowCount: actualRows,
        checksum: manifestChecksum,
        status: 'READY',
      },
    };
  });
}

workspaceRouter.post('/datasets/:id/chunks', async (req: AuthRequest, res) => {
  const parsed = saveDatasetChunkSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Valid chunkIndex and rows array are required.' });
  }
  const user = req.authUser!;
  try {
    const result = await saveDatasetChunkLocked({
      datasetId: req.params.id,
      actorUid: user.uid,
      chunkIndex: parsed.data.chunkIndex,
      rows: parsed.data.rows,
      chunkHash: parsed.data.chunkHash,
    });
    return res.status(result.status).json(result.body);
  } catch (error) {
    console.error('Failed to persist dataset chunk:', error);
    return res.status(500).json({ error: 'Failed to save dataset chunk.' });
  }
});

workspaceRouter.post('/datasets/:id/finalize', async (req: AuthRequest, res) => {
  const parsedBody = finalizeDatasetSchema.safeParse(req.body ?? {});
  if (!parsedBody.success) {
    return res.status(400).json({ error: 'Invalid finalize payload.' });
  }

  const user = req.authUser!;
  try {
    const result = await finalizeDatasetUploadLocked({
      datasetId: req.params.id,
      actorUid: user.uid,
      actorEmail: user.email,
      checksum: parsedBody.data.checksum,
    });
    return res.status(result.status).json(result.body);
  } catch (error) {
    console.error('Failed to finalize dataset:', error);
    return res.status(500).json({ error: 'Failed to finalize dataset upload.' });
  }
});

workspaceRouter.delete('/datasets/:id', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const result = await withTenantTransaction(user.uid, async (tx) => {
      const [record] = await tx
        .select()
        .from(datasets)
        .where(eq(datasets.id, req.params.id))
        .limit(1);
      if (!record) return { kind: 'NOT_FOUND' as const };

      const role = await getUserWorkspaceRoleInTx(tx, record.workspaceId, user.uid);
      if (!role || !hasMinimumRole(role, 'Admin')) {
        return { kind: 'FORBIDDEN' as const };
      }

      await tx
        .delete(datasets)
        .where(and(eq(datasets.id, record.id), eq(datasets.workspaceId, record.workspaceId)));
      await recordServerAuditLog(
        {
          workspaceId: record.workspaceId,
          actorUid: user.uid,
          actorEmail: user.email,
          actorRole: role,
          action: 'DELETE_DATASET',
          targetType: 'DATASET',
          targetId: record.id,
          details: `Deleted dataset "${record.filename}".`,
        },
        { tx, required: true }
      );
      return { kind: 'OK' as const };
    });

    if (result.kind === 'NOT_FOUND') return res.status(404).json({ error: 'Dataset not found.' });
    if (result.kind === 'FORBIDDEN') {
      return res.status(403).json({ error: 'Forbidden: Admin or Owner role required to delete datasets.' });
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Failed to delete dataset:', error);
    res.status(500).json({ error: 'Failed to delete dataset.' });
  }
});

// ---------------------------------------------------------------------------
// 4. Database-Backed Synchronous Operations (Honest Failure & Cancel Semantics)
// ---------------------------------------------------------------------------
const createJobSchema = z.object({
  workspaceId: z.string().trim().min(1).max(120).optional(),
  jobType: z.enum(['DATASET_AUDIT', 'BASELINE_SNAPSHOT', 'SCHEMA_VALIDATION']).default('DATASET_AUDIT'),
  datasetId: z.string().trim().max(120).optional(),
});

workspaceRouter.get('/jobs', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const wsIds = await getAccessibleWorkspaceIds(user.uid);
    const { limit, offset } = parsePagination(req.query as Record<string, unknown>, 50, 100);
    if (!wsIds.length) {
      return res.json({
        executionMode: 'SYNCHRONOUS',
        jobs: [],
        pagination: { limit, offset, count: 0, hasMore: false },
      });
    }
    const list = await withTenantTransaction(user.uid, async (tx) =>
      tx
        .select()
        .from(jobs)
        .where(inArray(jobs.workspaceId, wsIds))
        .orderBy(desc(jobs.createdAt))
        .limit(limit + 1)
        .offset(offset)
    );
    const hasMore = list.length > limit;
    const page = hasMore ? list.slice(0, limit) : list;
    res.json({
      executionMode: 'SYNCHRONOUS',
      jobs: page.map((j) => ({ ...j, executionMode: 'SYNCHRONOUS' })),
      pagination: { limit, offset, count: page.length, hasMore },
    });
  } catch (error) {
    console.error('Failed to list jobs:', error);
    res.status(500).json({ error: 'Failed to load jobs.' });
  }
});

workspaceRouter.post('/jobs', async (req: AuthRequest, res) => {
  const parsed = createJobSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid job request.' });
  }
  const user = req.authUser!;
  const workspaceId = parsed.data.workspaceId || user.defaultWorkspaceId;

  let role: string | null = null;
  let jobId: string | null = null;

  try {
    role = await getUserWorkspaceRole(workspaceId, user.uid);
    if (!role || !hasMinimumRole(role, 'Analyst')) {
      return res.status(403).json({ error: 'Forbidden: insufficient workspace permissions to run jobs.' });
    }

    jobId = `job-${crypto.randomBytes(6).toString('hex')}`;
    await withTenantTransaction(user.uid, (tx) =>
      tx.insert(jobs).values({
        id: jobId!,
        workspaceId,
        ownerUid: user.uid,
        jobType: parsed.data.jobType,
        status: 'RUNNING',
        progressPct: 25,
        payloadJson: { datasetId: parsed.data.datasetId || null, executionMode: 'SYNCHRONOUS' },
      })
    );

    const completedAt = new Date();
    const finalJob = await withTenantTransaction(user.uid, async (tx) => {
      const wsDatasets = await tx
        .select({
          id: datasets.id,
          filename: datasets.filename,
          rowCount: datasets.rowCount,
          columnCount: datasets.columnCount,
          schemaJson: datasets.schemaJson,
        })
        .from(datasets)
        .where(
          parsed.data.datasetId
            ? and(
                eq(datasets.workspaceId, workspaceId),
                eq(datasets.id, parsed.data.datasetId),
                eq(datasets.uploadState, 'READY')
              )
            : and(eq(datasets.workspaceId, workspaceId), eq(datasets.uploadState, 'READY'))
        );

      const totalRows = wsDatasets.reduce((acc, d) => acc + d.rowCount, 0);
      let resultPayload: Record<string, unknown>;

      if (parsed.data.jobType === 'BASELINE_SNAPSHOT') {
        const capturedBaselineIds: string[] = [];
        for (const ds of wsDatasets) {
          const profiles = Array.isArray(ds.schemaJson) ? (ds.schemaJson as Record<string, any>[]) : [];
          const columnStats = profiles.map((p) => ({
            name: String(p.name || 'unknown'),
            inferredType: String(p.inferredType || 'string'),
            nullPercentage: Number(p.nullPercentage) || 0,
            uniqueCount: Number(p.uniqueCount) || 0,
          }));
          const baseId = `base-${crypto.randomBytes(6).toString('hex')}`;
          await tx.insert(historicalBaselines).values({
            id: baseId,
            workspaceId,
            ownerUid: user.uid,
            datasetName: ds.filename,
            rowCount: ds.rowCount,
            duplicateRowCount: 0,
            duplicateIdsCount: 0,
            columnStatsJson: columnStats,
          });
          capturedBaselineIds.push(baseId);
        }
        resultPayload = {
          jobType: 'BASELINE_SNAPSHOT',
          executionMode: 'SYNCHRONOUS',
          baselinesCreated: capturedBaselineIds.length,
          baselineIds: capturedBaselineIds,
          executedAt: new Date().toISOString(),
          summary:
            capturedBaselineIds.length > 0
              ? `Persisted ${capturedBaselineIds.length} historical baseline snapshot(s) in PostgreSQL for drift comparison.`
              : 'No ready persisted datasets found in workspace to snapshot.',
        };
      } else if (parsed.data.jobType === 'SCHEMA_VALIDATION') {
        const findings: { dataset: string; status: 'VALID' | 'WARNING'; issues: string[] }[] = [];
        for (const ds of wsDatasets) {
          const profiles = Array.isArray(ds.schemaJson) ? (ds.schemaJson as Record<string, any>[]) : [];
          const issues: string[] = [];
          if (profiles.length === 0) issues.push('Missing column profile schema metadata.');
          const seenNames = new Set<string>();
          for (const p of profiles) {
            const colName = String(p.name || '').trim();
            if (!colName) issues.push('Encountered unnamed column in schema.');
            const lower = colName.toLowerCase();
            if (seenNames.has(lower)) issues.push(`Duplicate column name detected: "${colName}".`);
            seenNames.add(lower);
            if (Number(p.nullPercentage) >= 50) {
              issues.push(`Column "${colName}" has high null rate (${Number(p.nullPercentage).toFixed(1)}%).`);
            }
          }
          findings.push({
            dataset: ds.filename,
            status: issues.length === 0 ? 'VALID' : 'WARNING',
            issues,
          });
        }
        const warningCount = findings.filter((f) => f.status === 'WARNING').length;
        resultPayload = {
          jobType: 'SCHEMA_VALIDATION',
          executionMode: 'SYNCHRONOUS',
          datasetsValidated: wsDatasets.length,
          warningCount,
          findings,
          executedAt: new Date().toISOString(),
          summary:
            wsDatasets.length > 0
              ? `Validated ${wsDatasets.length} dataset schema(s): ${wsDatasets.length - warningCount} valid, ${warningCount} with schema warnings.`
              : 'No ready persisted datasets found in workspace to validate.',
        };
      } else {
        const datasetAudits = wsDatasets.map((ds) => {
          const profiles = Array.isArray(ds.schemaJson) ? (ds.schemaJson as Record<string, any>[]) : [];
          const highNullCols = profiles
            .filter((p) => Number(p.nullPercentage) >= 20)
            .map((p) => ({ name: String(p.name || ''), nullPercentage: Number(p.nullPercentage) }));
          const avgNullPct =
            profiles.length > 0
              ? Number(
                  (
                    profiles.reduce((sum, p) => sum + (Number(p.nullPercentage) || 0), 0) /
                    profiles.length
                  ).toFixed(2)
                )
              : 0;
          return {
            datasetId: ds.id,
            filename: ds.filename,
            rowCount: ds.rowCount,
            columnCount: ds.columnCount,
            avgNullPct,
            highNullColumnCount: highNullCols.length,
            highNullCols,
          };
        });
        resultPayload = {
          jobType: 'DATASET_AUDIT',
          executionMode: 'SYNCHRONOUS',
          datasetsAudited: wsDatasets.length,
          totalRowsInspected: totalRows,
          audits: datasetAudits,
          executedAt: new Date().toISOString(),
          summary:
            wsDatasets.length > 0
              ? `Audited ${wsDatasets.length} dataset(s) (${totalRows.toLocaleString()} rows): ${datasetAudits.reduce((s, a) => s + a.highNullColumnCount, 0)} column(s) exceed 20% null threshold.`
              : 'Completed DATASET_AUDIT: no ready server-persisted datasets found in workspace yet.',
        };
      }

      // Conditional transition: only advance RUNNING -> COMPLETED so terminal states are never overwritten.
      const [finished] = await tx
        .update(jobs)
        .set({
          status: 'COMPLETED',
          progressPct: 100,
          resultJson: resultPayload,
          completedAt,
        })
        .where(and(eq(jobs.id, jobId!), eq(jobs.status, 'RUNNING')))
        .returning();

      const resolved =
        finished ||
        (await tx.select().from(jobs).where(eq(jobs.id, jobId!)).limit(1))[0];

      await recordServerAuditLog(
        {
          workspaceId,
          actorUid: user.uid,
          actorEmail: user.email,
          actorRole: role!,
          action: 'RUN_JOB',
          targetType: 'JOB',
          targetId: jobId!,
          details: String(resultPayload.summary || parsed.data.jobType),
        },
        { tx, required: true }
      );

      return resolved;
    });

    res.status(201).json({
      executionMode: 'SYNCHRONOUS',
      job: { ...finalJob, executionMode: 'SYNCHRONOUS' },
    });
  } catch (error) {
    console.error('Failed to execute synchronous job:', error instanceof Error ? error.message : 'Unknown error');
    if (jobId) {
      try {
        await withTenantTransaction(user.uid, (tx) =>
          tx
            .update(jobs)
            .set({
              status: 'FAILED',
              errorMessage: 'Operation failed during server execution.',
              completedAt: new Date(),
            })
            .where(and(eq(jobs.id, jobId!), eq(jobs.status, 'RUNNING')))
        );
      } catch (updateErr) {
        console.error('Failed to mark job row as FAILED:', updateErr instanceof Error ? updateErr.message : 'Unknown');
      }
    }
    res.status(500).json({ error: 'Failed to execute analytical job.' });
  }
});

workspaceRouter.post('/jobs/:id/cancel', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const lookup = await withTenantTransaction(user.uid, async (tx) => {
      const [job] = await tx.select().from(jobs).where(eq(jobs.id, req.params.id)).limit(1);
      if (!job) return { kind: 'NOT_FOUND' as const };
      const role = await getUserWorkspaceRoleInTx(tx, job.workspaceId, user.uid);
      if (!role || !hasMinimumRole(role, 'Analyst')) return { kind: 'FORBIDDEN' as const };
      return { kind: 'OK' as const, job };
    });

    if (lookup.kind === 'NOT_FOUND') return res.status(404).json({ error: 'Job not found.' });
    if (lookup.kind === 'FORBIDDEN') {
      return res.status(403).json({ error: 'Forbidden: cannot cancel job outside your workspace.' });
    }

    const { job } = lookup;
    if (job.status === 'COMPLETED' || job.status === 'FAILED' || job.status === 'CANCELLED') {
      return res.status(409).json({
        code: 'JOB_ALREADY_TERMINAL',
        error: `Job is already in terminal state (${job.status}) and cannot be cancelled.`,
        job,
      });
    }

    // Synchronous operations run inside the initiating request and cannot be cancelled mid-execution.
    return res.status(409).json({
      code: 'SYNCHRONOUS_JOB_NOT_CANCELLABLE',
      error: 'Synchronous analytical jobs run to completion and cannot be cancelled mid-execution.',
      job,
    });
  } catch (error) {
    console.error('Failed to evaluate job cancellation:', error);
    res.status(500).json({ error: 'Failed to process job cancellation request.' });
  }
});

// ---------------------------------------------------------------------------
// 5. Cryptographically Secure Workspace Invitations
// ---------------------------------------------------------------------------
const createInvitationSchema = z.object({
  workspaceId: z.string().trim().min(1).max(120).optional(),
  email: z.string().trim().email().max(180),
  role: z.enum(['Viewer', 'Analyst', 'Editor', 'Admin']),
});

workspaceRouter.get('/invitations', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const { limit, offset } = parsePagination(req.query as Record<string, unknown>, 50, 100);
    const requestedWs = typeof req.query.workspaceId === 'string' ? req.query.workspaceId.trim() : null;

    let filterIds: string[];
    if (requestedWs) {
      const role = await getUserWorkspaceRole(requestedWs, user.uid);
      if (!role || !hasMinimumRole(role, 'Admin')) {
        return res.status(403).json({ error: 'Forbidden: Admin or Owner role required to list invitations.' });
      }
      filterIds = [requestedWs];
    } else {
      filterIds = await getAdminWorkspaceIds(user.uid);
      if (!filterIds.length) {
        return res.status(403).json({ error: 'Forbidden: Admin or Owner role required to list invitations.' });
      }
    }

    const list = await withTenantTransaction(user.uid, async (tx) =>
      tx
        .select({
          id: invitations.id,
          workspaceId: invitations.workspaceId,
          email: invitations.email,
          role: invitations.role,
          status: invitations.status,
          expiresAt: invitations.expiresAt,
          usedAt: invitations.usedAt,
          createdAt: invitations.createdAt,
        })
        .from(invitations)
        .where(inArray(invitations.workspaceId, filterIds))
        .orderBy(desc(invitations.createdAt))
        .limit(limit + 1)
        .offset(offset)
    );

    const hasMore = list.length > limit;
    const page = hasMore ? list.slice(0, limit) : list;
    res.json({ invitations: page, pagination: { limit, offset, count: page.length, hasMore } });
  } catch (error) {
    console.error('Failed to list invitations:', error);
    res.status(500).json({ error: 'Failed to load invitations.' });
  }
});

workspaceRouter.post('/invitations', async (req: AuthRequest, res) => {
  const parsed = createInvitationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Valid email and role are required.' });
  }
  const user = req.authUser!;
  const workspaceId = parsed.data.workspaceId || user.defaultWorkspaceId;

  try {
    const role = await getUserWorkspaceRole(workspaceId, user.uid);
    if (!role || !hasMinimumRole(role, 'Admin')) {
      return res.status(403).json({ error: 'Forbidden: Admin or Owner role required to create invitations.' });
    }

    const result = await createWorkspaceInvitation({
      workspaceId,
      email: parsed.data.email,
      role: parsed.data.role,
      invitedByUid: user.uid,
      invitedByEmail: user.email,
      invitedByRole: role,
    });

    res.status(201).json(result);
  } catch (error) {
    console.error('Failed to create invitation:', error);
    res.status(500).json({ error: 'Failed to create workspace invitation.' });
  }
});

workspaceRouter.post('/invitations/accept', async (req: AuthRequest, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!token || token.length < 20) {
    return res.status(400).json({ error: 'A valid invitation token is required.' });
  }
  const user = req.authUser!;

  try {
    const redeemed = await redeemWorkspaceInvitation({
      rawToken: token,
      userUid: user.uid,
      userEmail: user.email,
      emailVerified: user.emailVerified,
    });

    res.json({ success: true, ...redeemed });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'UNKNOWN';
    if (code === 'INVITATION_EMAIL_UNVERIFIED') {
      return res.status(403).json({
        code: 'EMAIL_VERIFICATION_REQUIRED',
        error: 'A verified email address is required to redeem workspace invitations.',
      });
    }
    if (code === 'INVITATION_INVALID') return res.status(404).json({ error: 'Invalid invitation token.' });
    if (code === 'INVITATION_USED') return res.status(409).json({ error: 'Invitation has already been used.' });
    if (code === 'INVITATION_EXPIRED') return res.status(410).json({ error: 'Invitation has expired.' });
    if (code === 'INVITATION_EMAIL_MISMATCH') {
      return res.status(403).json({ error: 'Invitation email does not match your authenticated account.' });
    }
    res.status(500).json({ error: 'Failed to accept invitation.' });
  }
});

// ---------------------------------------------------------------------------
// 6. Real Historical Baselines (For Genuine Data Drift Comparison)
// ---------------------------------------------------------------------------
const saveBaselineSchema = z.object({
  workspaceId: z.string().trim().min(1).max(120).optional(),
  datasetName: z.string().trim().min(1).max(180),
  rowCount: z.number().int().min(0),
  duplicateRowCount: z.number().int().min(0).default(0),
  duplicateIdsCount: z.number().int().min(0).default(0),
  columnStats: z.array(
    z.object({
      name: z.string(),
      inferredType: z.string(),
      nullPercentage: z.number(),
      uniqueCount: z.number(),
    })
  ),
});

workspaceRouter.get('/baselines', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const wsIds = await getAccessibleWorkspaceIds(user.uid);
    const { limit, offset } = parsePagination(req.query as Record<string, unknown>, 20, 100);
    if (!wsIds.length) {
      return res.json({ baselines: [], pagination: { limit, offset, count: 0, hasMore: false } });
    }

    const datasetName = typeof req.query.datasetName === 'string' ? req.query.datasetName : null;
    const rows = await withTenantTransaction(user.uid, async (tx) =>
      tx
        .select()
        .from(historicalBaselines)
        .where(
          datasetName
            ? and(inArray(historicalBaselines.workspaceId, wsIds), eq(historicalBaselines.datasetName, datasetName))
            : inArray(historicalBaselines.workspaceId, wsIds)
        )
        .orderBy(desc(historicalBaselines.capturedAt))
        .limit(limit + 1)
        .offset(offset)
    );

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    res.json({ baselines: page, pagination: { limit, offset, count: page.length, hasMore } });
  } catch (error) {
    console.error('Failed to fetch baselines:', error);
    res.status(500).json({ error: 'Failed to fetch historical baselines.' });
  }
});

workspaceRouter.post('/baselines', async (req: AuthRequest, res) => {
  const parsed = saveBaselineSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Valid baseline snapshot payload is required.' });
  }
  const user = req.authUser!;
  const workspaceId = parsed.data.workspaceId || user.defaultWorkspaceId;

  try {
    const role = await getUserWorkspaceRole(workspaceId, user.uid);
    if (!role || !hasMinimumRole(role, 'Analyst')) {
      return res.status(403).json({ error: 'Forbidden: Analyst role or higher required to record baselines.' });
    }

    const id = `base-${crypto.randomBytes(6).toString('hex')}`;
    const [created] = await withTenantTransaction(user.uid, async (tx) =>
      tx
        .insert(historicalBaselines)
        .values({
          id,
          workspaceId,
          ownerUid: user.uid,
          datasetName: parsed.data.datasetName,
          rowCount: parsed.data.rowCount,
          duplicateRowCount: parsed.data.duplicateRowCount,
          duplicateIdsCount: parsed.data.duplicateIdsCount,
          columnStatsJson: parsed.data.columnStats,
        })
        .returning()
    );

    res.status(201).json({ baseline: created });
  } catch (error) {
    console.error('Failed to store historical baseline:', error);
    res.status(500).json({ error: 'Failed to store historical baseline.' });
  }
});

// ---------------------------------------------------------------------------
// 7. Connectors (SSRF-Hardened Network Probing, Zero Fake Sync Claims)
// ---------------------------------------------------------------------------
const createConnectorSchema = z.object({
  workspaceId: z.string().trim().min(1).max(120).optional(),
  name: z.string().trim().min(2).max(120),
  type: z.enum(['POSTGRESQL', 'MYSQL', 'GOOGLE_SHEETS', 'REST_API', 'SNOWFLAKE', 'BIGQUERY']),
  host: z.string().trim().max(255).optional().default(''),
  port: z.number().int().min(1).max(65535).optional(),
  databaseName: z.string().trim().max(120).optional().default(''),
  endpointUrl: z.string().trim().max(500).optional().default(''),
  refreshCadence: z.enum(['MANUAL', 'HOURLY', 'DAILY', 'WEEKLY']).default('MANUAL'),
});

workspaceRouter.get('/connectors', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const { limit, offset } = parsePagination(req.query as Record<string, unknown>, 50, 100);
    const requestedWs = typeof req.query.workspaceId === 'string' ? req.query.workspaceId.trim() : null;

    let filterIds: string[];
    if (requestedWs) {
      const role = await getUserWorkspaceRole(requestedWs, user.uid);
      if (!role || !hasMinimumRole(role, 'Admin')) {
        return res.status(403).json({ error: 'Forbidden: Admin or Owner role required to list connectors.' });
      }
      filterIds = [requestedWs];
    } else {
      filterIds = await getAdminWorkspaceIds(user.uid);
      if (!filterIds.length) {
        return res.status(403).json({ error: 'Forbidden: Admin or Owner role required to list connectors.' });
      }
    }

    const list = await withTenantTransaction(user.uid, async (tx) =>
      tx
        .select()
        .from(connectors)
        .where(inArray(connectors.workspaceId, filterIds))
        .orderBy(desc(connectors.createdAt))
        .limit(limit + 1)
        .offset(offset)
    );

    const hasMore = list.length > limit;
    const page = hasMore ? list.slice(0, limit) : list;
    res.json({ connectors: page, pagination: { limit, offset, count: page.length, hasMore } });
  } catch (error) {
    console.error('Failed to list connectors:', error);
    res.status(500).json({ error: 'Failed to load connectors.' });
  }
});

workspaceRouter.post('/connectors', async (req: AuthRequest, res) => {
  const parsed = createConnectorSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid connector configuration.' });
  }
  const user = req.authUser!;
  const workspaceId = parsed.data.workspaceId || user.defaultWorkspaceId;

  try {
    const role = await getUserWorkspaceRole(workspaceId, user.uid);
    if (!role || !hasMinimumRole(role, 'Admin')) {
      return res.status(403).json({ error: 'Forbidden: Admin or Owner role required to configure connectors.' });
    }

    const isImplemented = parsed.data.type === 'REST_API' || parsed.data.type === 'POSTGRESQL';
    const initialStatus = isImplemented ? 'CONFIGURED_UNVERIFIED' : 'NOT_IMPLEMENTED';
    const id = `conn-${crypto.randomBytes(6).toString('hex')}`;

    const created = await withTenantTransaction(user.uid, async (tx) => {
      const [row] = await tx
        .insert(connectors)
        .values({
          id,
          workspaceId,
          ownerUid: user.uid,
          name: parsed.data.name,
          type: parsed.data.type,
          host: parsed.data.host || null,
          port: parsed.data.port ?? null,
          databaseName: parsed.data.databaseName || null,
          endpointUrl: parsed.data.endpointUrl || null,
          status: initialStatus,
          refreshCadence: parsed.data.refreshCadence,
        })
        .returning();

      await recordServerAuditLog(
        {
          workspaceId,
          actorUid: user.uid,
          actorEmail: user.email,
          actorRole: role,
          action: 'CREATE_CONNECTOR',
          targetType: 'CONNECTOR',
          targetId: row.id,
          details: `Configured ${parsed.data.type} connector "${parsed.data.name}".`,
        },
        { tx, required: true }
      );

      return row;
    });

    res.status(201).json({ connector: created });
  } catch (error) {
    console.error('Failed to create connector:', error);
    res.status(500).json({ error: 'Failed to save connector.' });
  }
});

workspaceRouter.post('/connectors/:id/test', limitConnectorProbeTraffic, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const lookup = await withTenantTransaction(user.uid, async (tx) => {
      const [conn] = await tx.select().from(connectors).where(eq(connectors.id, req.params.id)).limit(1);
      if (!conn) return { kind: 'NOT_FOUND' as const };
      const role = await getUserWorkspaceRoleInTx(tx, conn.workspaceId, user.uid);
      if (!role || !hasMinimumRole(role, 'Admin')) return { kind: 'FORBIDDEN' as const };
      return { kind: 'OK' as const, conn, role };
    });

    if (lookup.kind === 'NOT_FOUND') return res.status(404).json({ error: 'Connector not found.' });
    if (lookup.kind === 'FORBIDDEN') {
      return res.status(403).json({ error: 'Forbidden: Admin or Owner role required to test connectors.' });
    }

    const { conn, role } = lookup;
    const probe = await probeConnector({
      type: conn.type,
      host: conn.host,
      port: conn.port,
      endpointUrl: conn.endpointUrl,
    });

    const testedAt = new Date();
    const isReachable = probe.status === 'NETWORK_REACHABLE';
    const updated = await withTenantTransaction(user.uid, async (tx) => {
      const [row] = await tx
        .update(connectors)
        .set({
          status: probe.status,
          lastTestedAt: testedAt,
          lastError: isReachable ? null : probe.message,
        })
        .where(eq(connectors.id, conn.id))
        .returning();

      await recordServerAuditLog(
        {
          workspaceId: conn.workspaceId,
          actorUid: user.uid,
          actorEmail: user.email,
          actorRole: role,
          action: 'TEST_CONNECTOR',
          targetType: 'CONNECTOR',
          targetId: conn.id,
          details: `${conn.type} probe result: ${probe.status} (${probe.message})`,
          status: isReachable ? 'SUCCESS' : 'FAILED',
        },
        { tx, required: true }
      );

      return row;
    });

    res.json({ connector: updated, probe });
  } catch (error) {
    console.error('Connector probe error:', error);
    res.status(500).json({ error: 'Connector connectivity test failed.' });
  }
});

// ---------------------------------------------------------------------------
// 8. Authenticated Dashboard Persistence (CRUD, Optimistic Locking & Versions)
// ---------------------------------------------------------------------------
const dashboardStatusEnum = z.enum(['DRAFT', 'SAVED', 'PUBLISHED']);

const saveDashboardSchema = z.object({
  id: z.string().trim().min(1).max(140).optional(),
  workspaceId: z.string().trim().min(1).max(120).optional(),
  datasetKey: z.string().trim().min(1).max(200),
  name: z.string().trim().min(1).max(180),
  status: dashboardStatusEnum.optional().default('SAVED'),
  expectedVersion: z.number().int().min(1).optional(),
  versionComment: z.string().trim().max(240).optional(),
  definitionJson: z.record(z.string(), z.unknown()),
});

const patchDashboardSchema = z.object({
  name: z.string().trim().min(1).max(180).optional(),
  status: dashboardStatusEnum.optional(),
  expectedVersion: z.number().int().min(1).optional(),
  versionComment: z.string().trim().max(240).optional(),
  definitionJson: z.record(z.string(), z.unknown()).optional(),
});

const createDashboardVersionSchema = z.object({
  comment: z.string().trim().min(1).max(240),
  definitionJson: z.record(z.string(), z.unknown()).optional(),
});

export class OptimisticLockConflictError extends Error {
  currentVersion: number;
  constructor(currentVersion: number) {
    super(`Dashboard version conflict: expected a different version, current version is ${currentVersion}.`);
    this.name = 'OptimisticLockConflictError';
    this.currentVersion = currentVersion;
  }
}

export async function upsertWorkspaceDashboardAtomic(params: {
  id?: string;
  workspaceId: string;
  ownerUid: string;
  actorEmail?: string;
  actorRole?: string;
  datasetKey: string;
  name: string;
  status?: 'DRAFT' | 'SAVED' | 'PUBLISHED';
  expectedVersion?: number;
  versionComment?: string;
  definitionJson: Record<string, unknown>;
}) {
  const suppliedId = params.id?.trim();
  const dashboardId = suppliedId || `dash-${crypto.randomBytes(6).toString('hex')}`;
  const status = params.status || 'SAVED';
  const now = new Date();

  return withTenantTransaction(params.ownerUid, async (tx) => {
    if (suppliedId) {
      const [existing] = await tx
        .select()
        .from(dashboards)
        .where(and(eq(dashboards.id, dashboardId), eq(dashboards.workspaceId, params.workspaceId)))
        .limit(1);

      if (existing) {
        if (params.expectedVersion !== undefined && existing.version !== params.expectedVersion) {
          throw new OptimisticLockConflictError(existing.version);
        }
        const nextVersion = existing.version + 1;
        const [updated] = await tx
          .update(dashboards)
          .set({
            datasetKey: params.datasetKey,
            name: params.name,
            status,
            version: nextVersion,
            definitionJson: params.definitionJson,
            updatedAt: now,
          })
          .where(
            and(
              eq(dashboards.id, dashboardId),
              eq(dashboards.workspaceId, params.workspaceId),
              eq(dashboards.version, existing.version)
            )
          )
          .returning();

        if (!updated) {
          throw new OptimisticLockConflictError(existing.version);
        }

        await tx.insert(dashboardVersions).values({
          id: `dver-${crypto.randomBytes(6).toString('hex')}`,
          dashboardId,
          workspaceId: params.workspaceId,
          versionNumber: nextVersion,
          comment: params.versionComment || `Saved revision v${nextVersion}`,
          savedByUid: params.ownerUid,
          definitionJson: params.definitionJson,
          createdAt: now,
        });

        await recordServerAuditLog(
          {
            workspaceId: params.workspaceId,
            actorUid: params.ownerUid,
            actorEmail: params.actorEmail || '',
            actorRole: params.actorRole || 'Analyst',
            action: 'SAVE_DASHBOARD',
            targetType: 'DASHBOARD',
            targetId: updated.id,
            details: `Saved dashboard "${updated.name}" (v${updated.version}, status=${updated.status}).`,
          },
          { tx, required: true }
        );

        return updated;
      }

      const inserted = await tx
        .insert(dashboards)
        .values({
          id: dashboardId,
          workspaceId: params.workspaceId,
          datasetKey: params.datasetKey,
          ownerUid: params.ownerUid,
          name: params.name,
          status,
          version: 1,
          definitionJson: params.definitionJson,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: dashboards.id })
        .returning();

      if (inserted.length === 0) {
        throw new CrossTenantWriteConflictError('DASHBOARD');
      }

      await tx.insert(dashboardVersions).values({
        id: `dver-${crypto.randomBytes(6).toString('hex')}`,
        dashboardId,
        workspaceId: params.workspaceId,
        versionNumber: 1,
        comment: params.versionComment || 'Initial saved dashboard snapshot',
        savedByUid: params.ownerUid,
        definitionJson: params.definitionJson,
        createdAt: now,
      });

      await recordServerAuditLog(
        {
          workspaceId: params.workspaceId,
          actorUid: params.ownerUid,
          actorEmail: params.actorEmail || '',
          actorRole: params.actorRole || 'Analyst',
          action: 'SAVE_DASHBOARD',
          targetType: 'DASHBOARD',
          targetId: inserted[0].id,
          details: `Saved dashboard "${inserted[0].name}" (v${inserted[0].version}, status=${inserted[0].status}).`,
        },
        { tx, required: true }
      );

      return inserted[0];
    }

    const [inserted] = await tx
      .insert(dashboards)
      .values({
        id: dashboardId,
        workspaceId: params.workspaceId,
        datasetKey: params.datasetKey,
        ownerUid: params.ownerUid,
        name: params.name,
        status,
        version: 1,
        definitionJson: params.definitionJson,
        updatedAt: now,
      })
      .returning();

    await tx.insert(dashboardVersions).values({
      id: `dver-${crypto.randomBytes(6).toString('hex')}`,
      dashboardId,
      workspaceId: params.workspaceId,
      versionNumber: 1,
      comment: params.versionComment || 'Initial saved dashboard snapshot',
      savedByUid: params.ownerUid,
      definitionJson: params.definitionJson,
      createdAt: now,
    });

    await recordServerAuditLog(
      {
        workspaceId: params.workspaceId,
        actorUid: params.ownerUid,
        actorEmail: params.actorEmail || '',
        actorRole: params.actorRole || 'Analyst',
        action: 'SAVE_DASHBOARD',
        targetType: 'DASHBOARD',
        targetId: inserted.id,
        details: `Saved dashboard "${inserted.name}" (v${inserted.version}, status=${inserted.status}).`,
      },
      { tx, required: true }
    );

    return inserted;
  });
}

export async function patchWorkspaceDashboardAtomic(params: {
  id: string;
  workspaceId: string;
  actorUid: string;
  actorEmail?: string;
  actorRole?: string;
  name?: string;
  status?: 'DRAFT' | 'SAVED' | 'PUBLISHED';
  expectedVersion?: number;
  versionComment?: string;
  definitionJson?: Record<string, unknown>;
}) {
  const now = new Date();
  return withTenantTransaction(params.actorUid, async (tx) => {
    const [existing] = await tx
      .select()
      .from(dashboards)
      .where(and(eq(dashboards.id, params.id), eq(dashboards.workspaceId, params.workspaceId)))
      .limit(1);

    if (!existing) {
      return null;
    }

    if (params.expectedVersion !== undefined && existing.version !== params.expectedVersion) {
      throw new OptimisticLockConflictError(existing.version);
    }

    const nextVersion = existing.version + 1;
    const nextDefinition = (params.definitionJson ?? existing.definitionJson) as Record<string, unknown>;
    const [updated] = await tx
      .update(dashboards)
      .set({
        name: params.name ?? existing.name,
        status: params.status ?? existing.status,
        version: nextVersion,
        definitionJson: nextDefinition,
        updatedAt: now,
      })
      .where(
        and(
          eq(dashboards.id, existing.id),
          eq(dashboards.workspaceId, existing.workspaceId),
          eq(dashboards.version, existing.version)
        )
      )
      .returning();

    if (!updated) {
      throw new OptimisticLockConflictError(existing.version);
    }

    await tx.insert(dashboardVersions).values({
      id: `dver-${crypto.randomBytes(6).toString('hex')}`,
      dashboardId: existing.id,
      workspaceId: existing.workspaceId,
      versionNumber: nextVersion,
      comment: params.versionComment || `Updated to v${nextVersion} (${updated.status})`,
      savedByUid: params.actorUid,
      definitionJson: nextDefinition,
      createdAt: now,
    });

    await recordServerAuditLog(
      {
        workspaceId: existing.workspaceId,
        actorUid: params.actorUid,
        actorEmail: params.actorEmail || '',
        actorRole: params.actorRole || 'Analyst',
        action: 'UPDATE_DASHBOARD',
        targetType: 'DASHBOARD',
        targetId: updated.id,
        details: `Updated dashboard "${updated.name}" to v${updated.version} (status=${updated.status}).`,
      },
      { tx, required: true }
    );

    return updated;
  });
}

workspaceRouter.get('/dashboards', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const wsIds = await getAccessibleWorkspaceIds(user.uid);
    const { limit, offset } = parsePagination(req.query as Record<string, unknown>, 50, 100);
    if (!wsIds.length) {
      return res.json({ dashboards: [], pagination: { limit, offset, count: 0, hasMore: false } });
    }

    const requestedWs = typeof req.query.workspaceId === 'string' ? req.query.workspaceId : null;
    if (requestedWs && !wsIds.includes(requestedWs)) {
      return res.status(403).json({ error: 'Forbidden: cross-tenant dashboard access denied.' });
    }
    const datasetKey = typeof req.query.datasetKey === 'string' ? req.query.datasetKey : null;
    const filterIds = requestedWs ? [requestedWs] : wsIds;

    const rows = await withTenantTransaction(user.uid, async (tx) =>
      tx
        .select()
        .from(dashboards)
        .where(
          datasetKey
            ? and(inArray(dashboards.workspaceId, filterIds), eq(dashboards.datasetKey, datasetKey))
            : inArray(dashboards.workspaceId, filterIds)
        )
        .orderBy(desc(dashboards.updatedAt))
        .limit(limit + 1)
        .offset(offset)
    );

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    res.json({ dashboards: page, pagination: { limit, offset, count: page.length, hasMore } });
  } catch (error) {
    console.error('Failed to load dashboards:', error);
    res.status(500).json({ error: 'Failed to load dashboards.' });
  }
});

workspaceRouter.post('/dashboards', async (req: AuthRequest, res) => {
  const parsed = saveDashboardSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Valid dashboard datasetKey, name, and definitionJson are required.' });
  }
  const user = req.authUser!;
  const targetWorkspaceId = parsed.data.workspaceId || user.defaultWorkspaceId;

  try {
    const role = await getUserWorkspaceRole(targetWorkspaceId, user.uid);
    if (!role || !hasMinimumRole(role, 'Analyst')) {
      return res.status(403).json({ error: 'Forbidden: Analyst role or higher required to save dashboards.' });
    }

    const saved = await upsertWorkspaceDashboardAtomic({
      id: parsed.data.id,
      workspaceId: targetWorkspaceId,
      ownerUid: user.uid,
      actorEmail: user.email,
      actorRole: role,
      datasetKey: parsed.data.datasetKey,
      name: parsed.data.name,
      status: parsed.data.status,
      expectedVersion: parsed.data.expectedVersion,
      versionComment: parsed.data.versionComment,
      definitionJson: parsed.data.definitionJson,
    });

    res.status(201).json({ dashboard: saved });
  } catch (error) {
    if (error instanceof CrossTenantWriteConflictError) {
      return res.status(403).json({ error: error.message });
    }
    if (error instanceof OptimisticLockConflictError) {
      return res.status(409).json({
        code: 'VERSION_CONFLICT',
        error: error.message,
        currentVersion: error.currentVersion,
      });
    }
    console.error('Failed to save dashboard:', error);
    res.status(500).json({ error: 'Failed to save dashboard.' });
  }
});

workspaceRouter.patch('/dashboards/:id', async (req: AuthRequest, res) => {
  const parsed = patchDashboardSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid dashboard update payload.' });
  }
  const user = req.authUser!;

  try {
    const lookup = await withTenantTransaction(user.uid, async (tx) => {
      const [record] = await tx
        .select()
        .from(dashboards)
        .where(eq(dashboards.id, req.params.id))
        .limit(1);
      if (!record) return { kind: 'NOT_FOUND' as const };
      const role = await getUserWorkspaceRoleInTx(tx, record.workspaceId, user.uid);
      if (!role || !hasMinimumRole(role, 'Analyst')) return { kind: 'FORBIDDEN' as const };
      return { kind: 'OK' as const, record, role };
    });

    if (lookup.kind === 'NOT_FOUND') return res.status(404).json({ error: 'Dashboard not found.' });
    if (lookup.kind === 'FORBIDDEN') {
      return res.status(403).json({ error: 'Forbidden: Analyst role or higher required to update dashboards.' });
    }

    const updated = await patchWorkspaceDashboardAtomic({
      id: lookup.record.id,
      workspaceId: lookup.record.workspaceId,
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: lookup.role,
      name: parsed.data.name,
      status: parsed.data.status,
      expectedVersion: parsed.data.expectedVersion,
      versionComment: parsed.data.versionComment,
      definitionJson: parsed.data.definitionJson,
    });

    if (!updated) return res.status(404).json({ error: 'Dashboard not found.' });

    res.json({ dashboard: updated });
  } catch (error) {
    if (error instanceof OptimisticLockConflictError) {
      return res.status(409).json({
        code: 'VERSION_CONFLICT',
        error: error.message,
        currentVersion: error.currentVersion,
      });
    }
    console.error('Failed to update dashboard:', error);
    res.status(500).json({ error: 'Failed to update dashboard.' });
  }
});

workspaceRouter.delete('/dashboards/:id', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const result = await withTenantTransaction(user.uid, async (tx) => {
      const [record] = await tx
        .select()
        .from(dashboards)
        .where(eq(dashboards.id, req.params.id))
        .limit(1);

      if (!record) return { kind: 'NOT_FOUND' as const };

      const role = await getUserWorkspaceRoleInTx(tx, record.workspaceId, user.uid);
      const canDelete = role && (record.ownerUid === user.uid || hasMinimumRole(role, 'Admin'));
      if (!canDelete) return { kind: 'FORBIDDEN' as const };

      await tx
        .delete(dashboards)
        .where(and(eq(dashboards.id, record.id), eq(dashboards.workspaceId, record.workspaceId)));

      await recordServerAuditLog(
        {
          workspaceId: record.workspaceId,
          actorUid: user.uid,
          actorEmail: user.email,
          actorRole: role,
          action: 'DELETE_DASHBOARD',
          targetType: 'DASHBOARD',
          targetId: record.id,
          details: `Deleted dashboard "${record.name}".`,
        },
        { tx, required: true }
      );

      return { kind: 'OK' as const, id: record.id };
    });

    if (result.kind === 'NOT_FOUND') return res.status(404).json({ error: 'Dashboard not found.' });
    if (result.kind === 'FORBIDDEN') {
      return res.status(403).json({
        error: 'Forbidden: only the dashboard owner or a workspace Admin can delete this dashboard.',
      });
    }

    res.json({ success: true, id: result.id });
  } catch (error) {
    console.error('Failed to delete dashboard:', error);
    res.status(500).json({ error: 'Failed to delete dashboard.' });
  }
});

workspaceRouter.get('/dashboards/:id/versions', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const result = await withTenantTransaction(user.uid, async (tx) => {
      const [record] = await tx
        .select()
        .from(dashboards)
        .where(eq(dashboards.id, req.params.id))
        .limit(1);

      if (!record) return { kind: 'NOT_FOUND' as const };

      const role = await getUserWorkspaceRoleInTx(tx, record.workspaceId, user.uid);
      if (!role) return { kind: 'FORBIDDEN' as const };

      const versions = await tx
        .select()
        .from(dashboardVersions)
        .where(
          and(
            eq(dashboardVersions.dashboardId, record.id),
            eq(dashboardVersions.workspaceId, record.workspaceId)
          )
        )
        .orderBy(desc(dashboardVersions.versionNumber))
        .limit(50);

      return { kind: 'OK' as const, versions };
    });

    if (result.kind === 'NOT_FOUND') return res.status(404).json({ error: 'Dashboard not found.' });
    if (result.kind === 'FORBIDDEN') {
      return res.status(403).json({ error: 'Forbidden: cross-tenant dashboard version access denied.' });
    }

    res.json({ versions: result.versions });
  } catch (error) {
    console.error('Failed to load dashboard versions:', error);
    res.status(500).json({ error: 'Failed to load dashboard versions.' });
  }
});

workspaceRouter.post('/dashboards/:id/versions', async (req: AuthRequest, res) => {
  const parsed = createDashboardVersionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'A version comment is required.' });
  }
  const user = req.authUser!;

  try {
    const lookup = await withTenantTransaction(user.uid, async (tx) => {
      const [record] = await tx
        .select()
        .from(dashboards)
        .where(eq(dashboards.id, req.params.id))
        .limit(1);

      if (!record) return { kind: 'NOT_FOUND' as const };

      const role = await getUserWorkspaceRoleInTx(tx, record.workspaceId, user.uid);
      if (!role || !hasMinimumRole(role, 'Analyst')) return { kind: 'FORBIDDEN' as const };
      return { kind: 'OK' as const, record, role };
    });

    if (lookup.kind === 'NOT_FOUND') return res.status(404).json({ error: 'Dashboard not found.' });
    if (lookup.kind === 'FORBIDDEN') {
      return res.status(403).json({ error: 'Forbidden: Analyst role or higher required to snapshot versions.' });
    }

    const updated = await patchWorkspaceDashboardAtomic({
      id: lookup.record.id,
      workspaceId: lookup.record.workspaceId,
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: lookup.role,
      versionComment: parsed.data.comment,
      definitionJson: parsed.data.definitionJson,
    });

    if (!updated) return res.status(404).json({ error: 'Dashboard not found.' });

    const [latestVersion] = await withTenantTransaction(user.uid, async (tx) =>
      tx
        .select()
        .from(dashboardVersions)
        .where(
          and(
            eq(dashboardVersions.dashboardId, lookup.record.id),
            eq(dashboardVersions.versionNumber, updated.version)
          )
        )
        .limit(1)
    );

    res.status(201).json({ dashboard: updated, version: latestVersion });
  } catch (error) {
    console.error('Failed to create dashboard version snapshot:', error);
    res.status(500).json({ error: 'Failed to create dashboard version snapshot.' });
  }
});

// ---------------------------------------------------------------------------
// 9. Saved Insights API (PostgreSQL Workspace-Isolated Bookmarks)
// ---------------------------------------------------------------------------
const createSavedInsightSchema = z.object({
  workspaceId: z.string().trim().min(1).max(120).optional(),
  datasetId: z.string().trim().max(180).optional().nullable(),
  title: z.string().trim().min(1).max(200),
  insightType: z
    .enum(['INSIGHT', 'METRIC', 'DASHBOARD_STATE', 'QUESTION', 'SCENARIO', 'FORECAST'])
    .default('INSIGHT'),
  preview: z.string().trim().max(1000).optional().default(''),
  targetTab: z.string().trim().min(1).max(60).default('overview'),
  payload: z.record(z.string(), z.unknown()).optional().default({}),
});

workspaceRouter.get('/saved-insights', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const wsIds = await getAccessibleWorkspaceIds(user.uid);
    const { limit, offset } = parsePagination(req.query as Record<string, unknown>, 50, 100);
    if (!wsIds.length) {
      return res.json({ savedInsights: [], pagination: { limit, offset, count: 0, hasMore: false } });
    }

    const requestedWs = typeof req.query.workspaceId === 'string' ? req.query.workspaceId : null;
    if (requestedWs && !wsIds.includes(requestedWs)) {
      return res.status(403).json({ error: 'Forbidden: cross-tenant saved insights access denied.' });
    }

    const datasetId = typeof req.query.datasetId === 'string' ? req.query.datasetId : null;
    const filterIds = requestedWs ? [requestedWs] : wsIds;

    const rows = await withTenantTransaction(user.uid, async (tx) =>
      tx
        .select()
        .from(savedInsights)
        .where(
          datasetId
            ? and(inArray(savedInsights.workspaceId, filterIds), eq(savedInsights.datasetId, datasetId))
            : inArray(savedInsights.workspaceId, filterIds)
        )
        .orderBy(desc(savedInsights.updatedAt))
        .limit(limit + 1)
        .offset(offset)
    );

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    res.json({ savedInsights: page, pagination: { limit, offset, count: page.length, hasMore } });
  } catch (error) {
    console.error('Failed to list saved insights:', error);
    res.status(500).json({ error: 'Failed to load saved insights.' });
  }
});

workspaceRouter.post('/saved-insights', async (req: AuthRequest, res) => {
  const parsed = createSavedInsightSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Valid insight title and metadata are required.' });
  }
  const user = req.authUser!;
  const targetWorkspaceId = parsed.data.workspaceId || user.defaultWorkspaceId;

  try {
    const role = await getUserWorkspaceRole(targetWorkspaceId, user.uid);
    if (!role) {
      return res.status(403).json({ error: 'Forbidden: workspace membership required to save insights.' });
    }

    const id = `ins-${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date();
    const created = await withTenantTransaction(user.uid, async (tx) => {
      const [row] = await tx
        .insert(savedInsights)
        .values({
          id,
          workspaceId: targetWorkspaceId,
          userUid: user.uid,
          datasetId: parsed.data.datasetId ?? null,
          title: parsed.data.title,
          insightType: parsed.data.insightType,
          preview: parsed.data.preview,
          targetTab: parsed.data.targetTab,
          payloadJson: parsed.data.payload,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await recordServerAuditLog(
        {
          workspaceId: targetWorkspaceId,
          actorUid: user.uid,
          actorEmail: user.email,
          actorRole: role,
          action: 'SAVE_INSIGHT',
          targetType: 'SAVED_INSIGHT',
          targetId: id,
          details: `Bookmarked ${parsed.data.insightType}: "${parsed.data.title}".`,
        },
        { tx, required: true }
      );

      return row;
    });

    res.status(201).json({ savedInsight: created });
  } catch (error) {
    console.error('Failed to save insight:', error);
    res.status(500).json({ error: 'Failed to save insight.' });
  }
});

workspaceRouter.delete('/saved-insights/:id', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const result = await withTenantTransaction(user.uid, async (tx) => {
      const [record] = await tx
        .select()
        .from(savedInsights)
        .where(eq(savedInsights.id, req.params.id))
        .limit(1);

      if (!record) return { kind: 'NOT_FOUND' as const };

      const role = await getUserWorkspaceRoleInTx(tx, record.workspaceId, user.uid);
      const canDelete = role && (record.userUid === user.uid || hasMinimumRole(role, 'Admin'));
      if (!canDelete) return { kind: 'FORBIDDEN' as const };

      await tx
        .delete(savedInsights)
        .where(and(eq(savedInsights.id, record.id), eq(savedInsights.workspaceId, record.workspaceId)));

      await recordServerAuditLog(
        {
          workspaceId: record.workspaceId,
          actorUid: user.uid,
          actorEmail: user.email,
          actorRole: role,
          action: 'DELETE_SAVED_INSIGHT',
          targetType: 'SAVED_INSIGHT',
          targetId: record.id,
          details: `Removed saved insight "${record.title}".`,
        },
        { tx, required: true }
      );
      return { kind: 'OK' as const };
    });

    if (result.kind === 'NOT_FOUND') return res.status(404).json({ error: 'Saved insight not found.' });
    if (result.kind === 'FORBIDDEN') {
      return res.status(403).json({ error: 'Forbidden: cannot delete another user or workspace saved insight.' });
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Failed to delete saved insight:', error);
    res.status(500).json({ error: 'Failed to delete saved insight.' });
  }
});

// ---------------------------------------------------------------------------
// 10. Server-Side Audit Logs
// ---------------------------------------------------------------------------
workspaceRouter.get('/audit-logs', async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const { limit, offset } = parsePagination(req.query as Record<string, unknown>, 50, 100);
    const requestedWs = typeof req.query.workspaceId === 'string' ? req.query.workspaceId.trim() : null;

    let filterIds: string[];
    if (requestedWs) {
      const role = await getUserWorkspaceRole(requestedWs, user.uid);
      if (!role || !hasMinimumRole(role, 'Admin')) {
        return res.status(403).json({ error: 'Forbidden: Admin or Owner role required to read audit logs.' });
      }
      filterIds = [requestedWs];
    } else {
      filterIds = await getAdminWorkspaceIds(user.uid);
      if (!filterIds.length) {
        return res.status(403).json({ error: 'Forbidden: Admin or Owner role required to read audit logs.' });
      }
    }

    const logs = await withTenantTransaction(user.uid, async (tx) =>
      tx
        .select()
        .from(auditLogs)
        .where(inArray(auditLogs.workspaceId, filterIds))
        .orderBy(desc(auditLogs.createdAt))
        .limit(limit + 1)
        .offset(offset)
    );

    const hasMore = logs.length > limit;
    const page = hasMore ? logs.slice(0, limit) : logs;
    res.json({ auditLogs: page, pagination: { limit, offset, count: page.length, hasMore } });
  } catch (error) {
    console.error('Failed to load audit logs:', error);
    res.status(500).json({ error: 'Failed to load server audit logs.' });
  }
});
