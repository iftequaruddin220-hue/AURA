import { DatasetState } from '../types';
import { deleteJson, getJson, postJson } from './apiClient';

/**
 * AURA Persistence & Storage Engine
 *
 * Single persistence authority policy:
 * - Signed-out / browser-local mode: IndexedDB (with small localStorage fallback) is the sole store.
 *   No background unauthenticated network sync or silent recovery occurs.
 * - Authenticated workspace mode: PostgreSQL via verified `/api/v1/datasets` endpoints is the
 *   authoritative store, using explicit acknowledged requests with Firebase Bearer tokens.
 */

const DB_NAME = 'aura_enterprise_bi_db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
let databasePromise: Promise<IDBDatabase | null> | null = null;

function openDatabase(): Promise<IDBDatabase | null> {
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      resolve(null);
      return;
    }

    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event: any) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };

      request.onsuccess = (event: any) => {
        const db = event.target.result as IDBDatabase;
        db.onversionchange = () => {
          db.close();
          databasePromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        console.warn('AURA IndexedDB failed to open, falling back to LocalStorage');
        databasePromise = null;
        resolve(null);
      };
      request.onblocked = () => {
        databasePromise = null;
        resolve(null);
      };
    } catch {
      databasePromise = null;
      resolve(null);
    }
  });
  return databasePromise;
}

/** Persists browser-local state only (IndexedDB with small localStorage fallback). */
export async function persistItem<T>(key: string, value: T): Promise<boolean> {
  try {
    const db = await openDatabase();
    if (db) {
      return new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put({ key, value, updatedAt: Date.now() });

        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    }
  } catch (err) {
    console.warn(`IndexedDB save error for ${key}:`, err);
  }

  try {
    const serialized = JSON.stringify(value);
    if (serialized.length < 4 * 1024 * 1024) {
      localStorage.setItem(`aura_${key}`, serialized);
      return true;
    }
  } catch (err) {
    console.warn(`LocalStorage save error for ${key}:`, err);
  }
  return false;
}

/** Retrieves browser-local state only (IndexedDB with localStorage fallback). */
export async function retrieveItem<T>(key: string): Promise<T | null> {
  try {
    const db = await openDatabase();
    if (db) {
      const dbResult = await new Promise<T | null>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);

        req.onsuccess = () => {
          if (req.result && req.result.value !== undefined) {
            resolve(req.result.value as T);
          } else {
            resolve(null);
          }
        };

        req.onerror = () => resolve(null);
      });
      if (dbResult !== null) return dbResult;
    }
  } catch (err) {
    console.warn(`IndexedDB read error for ${key}:`, err);
  }

  try {
    const raw = localStorage.getItem(`aura_${key}`);
    if (raw) {
      return JSON.parse(raw) as T;
    }
  } catch {
    // Ignore malformed localStorage entries
  }

  return null;
}

export const saveStateAsync = persistItem;
export const loadStateAsync = retrieveItem;

export async function clearAllPersistedData(): Promise<void> {
  try {
    const db = await openDatabase();
    if (db) {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
    }
  } catch {
    // Ignore
  }

  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('aura_')) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}

// ---------------------------------------------------------------------------
// Explicit Authenticated Server Persistence (PostgreSQL Authoritative)
// ---------------------------------------------------------------------------

export interface ServerSaveResult {
  ok: boolean;
  id?: string;
  workspaceId?: string;
  error?: string;
}

const MAX_INLINE_DATASET_BYTES = 1_200_000;
const CHUNK_TARGET_BYTES = 450_000;

export async function saveDatasetToServer(
  dataset: DatasetState,
  token: string,
  workspaceId?: string | null
): Promise<ServerSaveResult> {
  try {
    const serialized = JSON.stringify(dataset);
    if (serialized.length <= MAX_INLINE_DATASET_BYTES) {
      const response = await postJson<{ id: string; workspaceId: string; status: string }>(
        '/api/v1/datasets',
        { ...dataset, workspaceId: workspaceId || undefined, storageMode: 'INLINE_JSON' },
        { token }
      );
      return { ok: true, id: response.id, workspaceId: response.workspaceId };
    }

    // Chunked persistence path for large datasets (up to 50 MB) without inflating global JSON body limit
    const rows = Array.isArray(dataset.cleanedRows) ? dataset.cleanedRows : [];
    const avgRowBytes = Math.max(
      128,
      Math.ceil(JSON.stringify(rows.slice(0, Math.min(25, rows.length))).length / Math.max(1, Math.min(25, rows.length)))
    );
    const rowsPerChunk = Math.max(50, Math.min(2000, Math.floor(CHUNK_TARGET_BYTES / avgRowBytes)));
    const chunks: typeof rows[] = [];
    for (let i = 0; i < rows.length; i += rowsPerChunk) {
      chunks.push(rows.slice(i, i + rowsPerChunk));
    }

    const metadataOnly = {
      ...dataset,
      cleanedRows: [],
      rawRows: [],
      totalRowCount: rows.length,
      storageMode: 'CHUNKED_DB',
      chunkCount: chunks.length,
      workspaceId: workspaceId || undefined,
    };

    const headerRes = await postJson<{ id: string; workspaceId: string; status: string }>(
      '/api/v1/datasets',
      metadataOnly,
      { token }
    );

    for (let idx = 0; idx < chunks.length; idx++) {
      await postJson(
        `/api/v1/datasets/${encodeURIComponent(headerRes.id)}/chunks`,
        {
          workspaceId: headerRes.workspaceId,
          chunkIndex: idx,
          rows: chunks[idx],
        },
        { token }
      );
    }

    return { ok: true, id: headerRes.id, workspaceId: headerRes.workspaceId };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to save dataset to workspace database.',
    };
  }
}

export async function loadDatasetsFromServer(
  token: string,
  workspaceId?: string | null
): Promise<{ ok: boolean; datasets: DatasetState[]; error?: string }> {
  try {
    const query = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : '';
    const listing = await getJson<{ datasets: { id: string }[] }>(`/api/v1/datasets${query}`, { token });
    const loaded: DatasetState[] = [];
    for (const summary of listing.datasets || []) {
      const item = await getJson<DatasetState>(`/api/v1/datasets/${encodeURIComponent(summary.id)}`, { token });
      if (item && typeof item.filename === 'string') {
        loaded.push({ ...item, id: summary.id });
      }
    }
    return { ok: true, datasets: loaded };
  } catch (error) {
    return {
      ok: false,
      datasets: [],
      error: error instanceof Error ? error.message : 'Failed to load datasets from workspace database.',
    };
  }
}

export async function deleteDatasetFromServer(
  datasetId: string,
  token: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    await deleteJson<{ success: boolean }>(`/api/v1/datasets/${encodeURIComponent(datasetId)}`, { token });
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to delete dataset from workspace database.',
    };
  }
}
