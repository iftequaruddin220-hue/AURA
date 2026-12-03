/**
 * AURA Persistence & Storage Engine
 * Provides persistent local storage via IndexedDB with fallback to LocalStorage.
 * Guarantees that datasets, models, cleaning history, and dashboards persist across page reloads.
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

export async function persistItem<T>(key: string, value: T): Promise<boolean> {
  // Sync datasets to server repository in background when available
  if (key === 'datasets_v1' && Array.isArray(value) && typeof window !== 'undefined' && typeof fetch !== 'undefined') {
    value.forEach((ds: any) => {
      if (ds && ds.filename) {
        fetch('/api/v1/datasets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(ds),
        }).catch(() => undefined);
      }
    });
  }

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

  // Fallback to localStorage if small enough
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

  // Fallback to localStorage
  try {
    const raw = localStorage.getItem(`aura_${key}`);
    if (raw) {
      return JSON.parse(raw) as T;
    }
  } catch {
    // Ignore error
  }

  // Server recovery fallback for datasets_v1
  if (key === 'datasets_v1' && typeof window !== 'undefined' && typeof fetch !== 'undefined') {
    try {
      const resp = await fetch('/api/v1/datasets');
      if (resp.ok) {
        const body = await resp.json();
        if (Array.isArray(body?.datasets) && body.datasets.length > 0) {
          const loaded: any[] = [];
          for (const summary of body.datasets) {
            const single = await fetch(`/api/v1/datasets/${encodeURIComponent(summary.id)}`).then((r) => r.json()).catch(() => null);
            if (single) loaded.push(single);
          }
          if (loaded.length > 0) return loaded as T;
        }
      }
    } catch {
      // Ignore server recovery error
    }
  }
  try {
    const raw = localStorage.getItem(`aura_${key}`);
    if (raw) {
      return JSON.parse(raw) as T;
    }
  } catch {
    // Ignore error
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
