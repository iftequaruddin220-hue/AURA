import { DatasetState } from '../types';
import { deleteJson, getJson, postJson } from './apiClient';
import { deserializeDatasetFromServer, serializeDatasetForServer } from './datasetPersistence';

/**
 * AURA Persistence & Storage Engine
 *
 * Single persistence authority policy:
 * - Signed-out / browser-local mode: IndexedDB (with small localStorage fallback) is the sole store.
 *   No background unauthenticated network sync or silent recovery occurs.
 * - Authenticated workspace mode: PostgreSQL via verified `/api/v1/datasets` endpoints is the
 *   authoritative store, using explicit acknowledged requests with Firebase Bearer tokens,
 *   exact UTF-8 byte chunking, SHA-256 integrity hashes, and staged upload finalization.
 */

const DB_NAME = 'aura_enterprise_bi_db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
let databasePromise: Promise<IDBDatabase | null> | null = null;
const utf8Encoder = new TextEncoder();

export function measureUtf8Bytes(input: string): number {
  return utf8Encoder.encode(input).byteLength;
}

export async function computeSha256Hex(input: string): Promise<string> {
  const subtle = typeof globalThis.crypto !== 'undefined' ? globalThis.crypto.subtle : undefined;
  if (!subtle || typeof subtle.digest !== 'function') {
    throw new Error(
      'Cryptographic SHA-256 verification requires Web Crypto API (crypto.subtle) in a secure HTTPS or localhost context. Upload aborted to prevent checksum mismatch.'
    );
  }
  const bytes = utf8Encoder.encode(input);
  const digest = await subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Splits rows into chunks strictly bounded by exact serialized UTF-8 byte size
 * and maximum rows per chunk, preventing oversized JSON requests even on wide rows.
 */
export function chunkRowsByUtf8Bytes<T>(
  rows: T[],
  maxBytes = 450_000,
  maxRowsPerChunk = 2_000
): Array<{ rows: T[]; serialized: string; byteSize: number }> {
  if (!rows.length) return [];

  const chunks: Array<{ rows: T[]; serialized: string; byteSize: number }> = [];
  let currentRows: T[] = [];
  let currentParts: string[] = [];
  let currentBytes = 2; // '[' + ']'

  for (const row of rows) {
    const rowJson = JSON.stringify(row);
    const rowBytes = measureUtf8Bytes(rowJson);
    const commaBytes = currentParts.length > 0 ? 1 : 0;

    if (
      currentRows.length > 0 &&
      (currentBytes + commaBytes + rowBytes > maxBytes || currentRows.length >= maxRowsPerChunk)
    ) {
      const serialized = `[${currentParts.join(',')}]`;
      chunks.push({
        rows: currentRows,
        serialized,
        byteSize: measureUtf8Bytes(serialized),
      });
      currentRows = [];
      currentParts = [];
      currentBytes = 2;
    }

    currentRows.push(row);
    currentParts.push(rowJson);
    currentBytes += (currentParts.length > 1 ? 1 : 0) + rowBytes;
  }

  if (currentRows.length > 0) {
    const serialized = `[${currentParts.join(',')}]`;
    chunks.push({
      rows: currentRows,
      serialized,
      byteSize: measureUtf8Bytes(serialized),
    });
  }

  return chunks;
}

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
    if (measureUtf8Bytes(serialized) < 4 * 1024 * 1024) {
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
    const inlinePayload = serializeDatasetForServer(dataset, { omitRows: false });
    const serialized = JSON.stringify(inlinePayload);
    const totalInlineBytes = measureUtf8Bytes(serialized);

    if (totalInlineBytes <= MAX_INLINE_DATASET_BYTES) {
      const response = await postJson<{ id: string; workspaceId: string; status: string }>(
        '/api/v1/datasets',
        { ...inlinePayload, workspaceId: workspaceId || undefined, storageMode: 'INLINE_JSON' },
        { token }
      );
      return { ok: true, id: response.id, workspaceId: response.workspaceId };
    }

    // Staged chunked upload with exact UTF-8 byte sizing and per-chunk + manifest SHA-256 verification.
    const rows = Array.isArray(dataset.cleanedRows) ? dataset.cleanedRows : [];
    const chunks = chunkRowsByUtf8Bytes(rows, CHUNK_TARGET_BYTES, 2000);
    const chunkHashes = await Promise.all(chunks.map((c) => computeSha256Hex(c.serialized)));
    const manifestChecksum = await computeSha256Hex(chunkHashes.join('\n'));
    const totalChunkBytes = chunks.reduce((sum, c) => sum + c.byteSize, 0);

    const metadataOnly = {
      ...serializeDatasetForServer(dataset, { omitRows: true }),
      totalRowCount: rows.length,
      storageMode: 'CHUNKED_DB' as const,
      chunkCount: chunks.length,
      expectedByteSize: totalChunkBytes,
      checksum: manifestChecksum,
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
          rows: chunks[idx].rows,
          chunkHash: chunkHashes[idx],
        },
        { token }
      );
    }

    await postJson(
      `/api/v1/datasets/${encodeURIComponent(headerRes.id)}/finalize`,
      { checksum: manifestChecksum },
      { token }
    );

    return { ok: true, id: headerRes.id, workspaceId: headerRes.workspaceId };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to save dataset to workspace database.',
    };
  }
}

interface ChunkPageResponse {
  datasetId: string;
  totalChunks: number;
  chunkOffset: number;
  chunkLimit: number;
  hasMore: boolean;
  chunks: Array<{
    chunkIndex: number;
    rowCount: number;
    byteSize: number;
    rows: Record<string, unknown>[];
  }>;
}

export async function loadDatasetsFromServer(
  token: string,
  workspaceId?: string | null
): Promise<{ ok: boolean; datasets: DatasetState[]; error?: string }> {
  try {
    const query = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : '';
    const listing = await getJson<{ datasets: Array<{ id: string; storageMode?: string; chunkCount?: number }> }>(
      `/api/v1/datasets${query}`,
      { token }
    );
    const loaded: DatasetState[] = [];
    for (const summary of listing.datasets || []) {
      if (summary.storageMode === 'CHUNKED_DB' && (summary.chunkCount ?? 0) > 0) {
        const metaItem = await getJson<unknown>(
          `/api/v1/datasets/${encodeURIComponent(summary.id)}?includeRows=false`,
          { token }
        );
        const reassembledRows: Record<string, unknown>[] = [];
        let chunkOffset = 0;
        let hasMore = true;
        while (hasMore) {
          const page = await getJson<ChunkPageResponse>(
            `/api/v1/datasets/${encodeURIComponent(summary.id)}/chunks?chunkOffset=${chunkOffset}&chunkLimit=10`,
            { token }
          );
          for (const chunk of page.chunks || []) {
            if (Array.isArray(chunk.rows)) {
              reassembledRows.push(...chunk.rows);
            }
          }
          hasMore = Boolean(page.hasMore);
          chunkOffset += (page.chunks || []).length || 10;
        }
        const restored = deserializeDatasetFromServer(metaItem, {
          id: summary.id,
          reassembledRows: reassembledRows as DatasetState['cleanedRows'],
        });
        if (restored) {
          loaded.push(restored);
        }
      } else {
        const rawItem = await getJson<unknown>(`/api/v1/datasets/${encodeURIComponent(summary.id)}`, { token });
        const restored = deserializeDatasetFromServer(rawItem, { id: summary.id });
        if (restored) {
          loaded.push(restored);
        }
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
