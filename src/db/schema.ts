import { relations } from 'drizzle-orm';
import {
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  role: text('role').notNull().default('Viewer'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workspaces = pgTable('workspaces', {
  id: text('id').primaryKey(),
  ownerUid: text('owner_uid')
    .references(() => users.uid, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    id: serial('id').primaryKey(),
    workspaceId: text('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    userUid: text('user_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('Analyst'),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('workspace_member_unique').on(table.workspaceId, table.userUid),
  ]
);

export const datasets = pgTable(
  'datasets',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    ownerUid: text('owner_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    filename: text('filename').notNull(),
    rowCount: integer('row_count').notNull().default(0),
    columnCount: integer('column_count').notNull().default(0),
    storageMode: text('storage_mode').notNull().default('INLINE_JSON'),
    uploadState: text('upload_state').notNull().default('READY'),
    chunkCount: integer('chunk_count').notNull().default(0),
    expectedChunkCount: integer('expected_chunk_count').notNull().default(0),
    expectedRowCount: integer('expected_row_count').notNull().default(0),
    expectedByteSize: integer('expected_byte_size').notNull().default(0),
    checksum: text('checksum'),
    schemaJson: jsonb('schema_json'),
    payloadJson: jsonb('payload_json').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('datasets_workspace_updated_idx').on(table.workspaceId, table.updatedAt),
  ]
);

export const datasetChunks = pgTable(
  'dataset_chunks',
  {
    id: serial('id').primaryKey(),
    datasetId: text('dataset_id')
      .references(() => datasets.id, { onDelete: 'cascade' })
      .notNull(),
    workspaceId: text('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    chunkIndex: integer('chunk_index').notNull(),
    rowCount: integer('row_count').notNull().default(0),
    byteSize: integer('byte_size').notNull().default(0),
    chunkHash: text('chunk_hash'),
    rowsJson: jsonb('rows_json').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('dataset_chunk_unique').on(table.datasetId, table.chunkIndex),
  ]
);

export const dashboards = pgTable(
  'dashboards',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    datasetKey: text('dataset_key').notNull(),
    ownerUid: text('owner_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    status: text('status').notNull().default('DRAFT'),
    version: integer('version').notNull().default(1),
    definitionJson: jsonb('definition_json').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('dashboards_workspace_updated_idx').on(table.workspaceId, table.updatedAt),
  ]
);

export const dashboardVersions = pgTable(
  'dashboard_versions',
  {
    id: text('id').primaryKey(),
    dashboardId: text('dashboard_id')
      .references(() => dashboards.id, { onDelete: 'cascade' })
      .notNull(),
    workspaceId: text('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    versionNumber: integer('version_number').notNull(),
    comment: text('comment').notNull().default(''),
    savedByUid: text('saved_by_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    definitionJson: jsonb('definition_json').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('dashboard_versions_dash_ver_unique').on(table.dashboardId, table.versionNumber),
    index('dashboard_versions_workspace_created_idx').on(table.workspaceId, table.createdAt),
  ]
);

export const jobs = pgTable(
  'jobs',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    ownerUid: text('owner_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    jobType: text('job_type').notNull(),
    status: text('status').notNull().default('QUEUED'),
    progressPct: integer('progress_pct').notNull().default(0),
    payloadJson: jsonb('payload_json'),
    resultJson: jsonb('result_json'),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
  },
  (table) => [
    index('jobs_workspace_created_idx').on(table.workspaceId, table.createdAt),
  ]
);

export const invitations = pgTable(
  'invitations',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    email: text('email').notNull(),
    role: text('role').notNull(),
    invitedByUid: text('invited_by_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    status: text('status').notNull().default('PENDING'),
    expiresAt: timestamp('expires_at').notNull(),
    usedAt: timestamp('used_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('invitations_workspace_created_idx').on(table.workspaceId, table.createdAt),
  ]
);

export const historicalBaselines = pgTable(
  'historical_baselines',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    ownerUid: text('owner_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    datasetName: text('dataset_name').notNull(),
    rowCount: integer('row_count').notNull().default(0),
    duplicateRowCount: integer('duplicate_row_count').notNull().default(0),
    duplicateIdsCount: integer('duplicate_ids_count').notNull().default(0),
    columnStatsJson: jsonb('column_stats_json').notNull(),
    capturedAt: timestamp('captured_at').defaultNow().notNull(),
  },
  (table) => [
    index('baselines_workspace_captured_idx').on(table.workspaceId, table.capturedAt),
  ]
);

export const connectors = pgTable(
  'connectors',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    ownerUid: text('owner_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    type: text('type').notNull(),
    host: text('host'),
    port: integer('port'),
    databaseName: text('database_name'),
    endpointUrl: text('endpoint_url'),
    status: text('status').notNull().default('CONFIGURED_UNVERIFIED'),
    lastTestedAt: timestamp('last_tested_at'),
    lastError: text('last_error'),
    refreshCadence: text('refresh_cadence').notNull().default('MANUAL'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('connectors_workspace_created_idx').on(table.workspaceId, table.createdAt),
  ]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id'),
    actorUid: text('actor_uid').notNull(),
    actorEmail: text('actor_email').notNull(),
    actorRole: text('actor_role').notNull(),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    details: text('details').notNull(),
    status: text('status').notNull().default('SUCCESS'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('audit_logs_workspace_created_idx').on(table.workspaceId, table.createdAt),
  ]
);

export const savedInsights = pgTable(
  'saved_insights',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    userUid: text('user_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    datasetId: text('dataset_id'),
    title: text('title').notNull(),
    insightType: text('insight_type').notNull().default('INSIGHT'),
    preview: text('preview').notNull().default(''),
    targetTab: text('target_tab').notNull().default('overview'),
    payloadJson: jsonb('payload_json').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('saved_insights_workspace_updated_idx').on(table.workspaceId, table.updatedAt),
    index('saved_insights_user_workspace_idx').on(table.userUid, table.workspaceId),
  ]
);

export const rateLimitBuckets = pgTable(
  'rate_limit_buckets',
  {
    bucketKey: text('bucket_key').notNull(),
    windowStart: timestamp('window_start').notNull(),
    requestCount: integer('request_count').notNull().default(1),
    expiresAt: timestamp('expires_at').notNull(),
  },
  (table) => [
    uniqueIndex('rate_limit_bucket_window_unique').on(table.bucketKey, table.windowStart),
    index('rate_limit_expires_idx').on(table.expiresAt),
  ]
);

export const aiUsageLedger = pgTable(
  'ai_usage_ledger',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    monthKey: text('month_key').notNull(),
    requestsCount: integer('requests_count').notNull().default(0),
    estimatedTokens: integer('estimated_tokens').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('ai_usage_workspace_month_unique').on(table.workspaceId, table.monthKey),
  ]
);

export const usersRelations = relations(users, ({ many }) => ({
  workspaces: many(workspaces),
  memberships: many(workspaceMembers),
  datasets: many(datasets),
  dashboards: many(dashboards),
  savedInsights: many(savedInsights),
}));

export const workspacesRelations = relations(workspaces, ({ one, many }) => ({
  owner: one(users, {
    fields: [workspaces.ownerUid],
    references: [users.uid],
  }),
  members: many(workspaceMembers),
  datasets: many(datasets),
  dashboards: many(dashboards),
  jobs: many(jobs),
  invitations: many(invitations),
  savedInsights: many(savedInsights),
  aiUsage: many(aiUsageLedger),
}));
