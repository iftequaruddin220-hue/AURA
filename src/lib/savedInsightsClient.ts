import { ActiveTab, SavedInsightBookmark } from '../types';
import { deleteJson, getJson, postJson } from './apiClient';
import { persistItem, retrieveItem } from './storageEngine';

const LOCAL_BOOKMARKS_KEY = 'local_v2_bookmarks';

export interface ServerSavedInsightRecord {
  id: string;
  workspaceId: string;
  userUid: string;
  datasetId: string | null;
  title: string;
  insightType: SavedInsightBookmark['type'];
  preview: string;
  targetTab: string;
  payloadJson: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSavedInsightInput {
  workspaceId?: string | null;
  datasetId?: string | null;
  title: string;
  type: SavedInsightBookmark['type'];
  preview: string;
  targetTab: ActiveTab;
  payload?: Record<string, unknown>;
}

function mapServerRecord(record: ServerSavedInsightRecord): SavedInsightBookmark {
  return {
    id: record.id,
    orgId: record.workspaceId,
    workspaceId: record.workspaceId,
    userId: record.userUid,
    title: record.title,
    type: record.insightType,
    preview: record.preview,
    createdAt: record.createdAt,
    targetTab: (record.targetTab as ActiveTab) || 'overview',
    payload: {
      ...(record.payloadJson || {}),
      datasetId: record.datasetId,
    },
  };
}

export async function loadLocalSavedInsights(): Promise<SavedInsightBookmark[]> {
  const items = await retrieveItem<SavedInsightBookmark[]>(LOCAL_BOOKMARKS_KEY);
  return Array.isArray(items) ? items : [];
}

export async function clearLocalSavedInsights(): Promise<void> {
  await persistItem<SavedInsightBookmark[]>(LOCAL_BOOKMARKS_KEY, []);
}

export async function listSavedInsights(options: {
  isAuthenticated: boolean;
  token?: string | null;
  workspaceId?: string | null;
}): Promise<{ ok: boolean; items: SavedInsightBookmark[]; source: 'POSTGRESQL' | 'BROWSER_LOCAL'; error?: string }> {
  if (options.isAuthenticated) {
    if (!options.token) {
      return {
        ok: false,
        items: [],
        source: 'POSTGRESQL',
        error: 'Authentication token unavailable. Sign in again to load workspace saved insights.',
      };
    }
    try {
      const query = options.workspaceId ? `?workspaceId=${encodeURIComponent(options.workspaceId)}` : '';
      const response = await getJson<{ savedInsights: ServerSavedInsightRecord[] }>(
        `/api/v1/saved-insights${query}`,
        { token: options.token }
      );
      return {
        ok: true,
        items: (response.savedInsights || []).map(mapServerRecord),
        source: 'POSTGRESQL',
      };
    } catch (error) {
      return {
        ok: false,
        items: [],
        source: 'POSTGRESQL',
        error: error instanceof Error ? error.message : 'Failed to load workspace saved insights.',
      };
    }
  }

  const localItems = await loadLocalSavedInsights();
  return { ok: true, items: localItems, source: 'BROWSER_LOCAL' };
}

export async function createSavedInsight(
  input: CreateSavedInsightInput,
  options: { isAuthenticated: boolean; token?: string | null }
): Promise<{ ok: boolean; item?: SavedInsightBookmark; source: 'POSTGRESQL' | 'BROWSER_LOCAL'; error?: string }> {
  if (options.isAuthenticated) {
    if (!options.token) {
      return {
        ok: false,
        source: 'POSTGRESQL',
        error: 'Authentication token unavailable. Could not save insight to workspace database.',
      };
    }
    try {
      const response = await postJson<{ savedInsight: ServerSavedInsightRecord }>(
        '/api/v1/saved-insights',
        {
          workspaceId: input.workspaceId || undefined,
          datasetId: input.datasetId || undefined,
          title: input.title,
          insightType: input.type,
          preview: input.preview,
          targetTab: input.targetTab,
          payload: input.payload || {},
        },
        { token: options.token }
      );
      return {
        ok: true,
        item: mapServerRecord(response.savedInsight),
        source: 'POSTGRESQL',
      };
    } catch (error) {
      return {
        ok: false,
        source: 'POSTGRESQL',
        error: error instanceof Error ? error.message : 'Failed to save insight to workspace database.',
      };
    }
  }

  const existing = await loadLocalSavedInsights();
  const created: SavedInsightBookmark = {
    id: `local-ins-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    orgId: 'browser-local',
    workspaceId: 'browser-local',
    userId: 'browser-local',
    title: input.title,
    type: input.type,
    preview: input.preview,
    createdAt: new Date().toISOString(),
    targetTab: input.targetTab,
    payload: input.payload || {},
  };
  await persistItem(LOCAL_BOOKMARKS_KEY, [created, ...existing]);
  return { ok: true, item: created, source: 'BROWSER_LOCAL' };
}

export async function removeSavedInsight(
  id: string,
  options: { isAuthenticated: boolean; token?: string | null }
): Promise<{ ok: boolean; error?: string }> {
  if (options.isAuthenticated) {
    if (!options.token) {
      return { ok: false, error: 'Authentication token unavailable.' };
    }
    try {
      await deleteJson<{ success: boolean }>(`/api/v1/saved-insights/${encodeURIComponent(id)}`, {
        token: options.token,
      });
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Failed to remove saved insight.',
      };
    }
  }

  const existing = await loadLocalSavedInsights();
  await persistItem(
    LOCAL_BOOKMARKS_KEY,
    existing.filter((item) => item.id !== id)
  );
  return { ok: true };
}

export async function migrateLegacyLocalInsightsToWorkspace(options: {
  token: string;
  workspaceId?: string | null;
}): Promise<{ migratedCount: number; failedCount: number }> {
  const localItems = await loadLocalSavedInsights();
  if (localItems.length === 0) return { migratedCount: 0, failedCount: 0 };

  let migratedCount = 0;
  let failedCount = 0;
  const remaining: SavedInsightBookmark[] = [];

  for (const item of localItems) {
    const res = await createSavedInsight(
      {
        workspaceId: options.workspaceId,
        datasetId: typeof item.payload?.datasetId === 'string' ? item.payload.datasetId : undefined,
        title: item.title,
        type: item.type,
        preview: item.preview,
        targetTab: item.targetTab,
        payload: item.payload,
      },
      { isAuthenticated: true, token: options.token }
    );
    if (res.ok) {
      migratedCount++;
    } else {
      failedCount++;
      remaining.push(item);
    }
  }

  await persistItem(LOCAL_BOOKMARKS_KEY, remaining);
  return { migratedCount, failedCount };
}
