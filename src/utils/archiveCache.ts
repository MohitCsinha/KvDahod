import { Album, Category, Photograph } from '../types/archive';

const DB_NAME = 'kvd_archive_idb_v1';
const DB_VERSION = 1;
const SNAPSHOT_STORE = 'snapshots';
const VIDEO_STORE = 'videos';
const PUBLIC_LS_FALLBACK_KEY = 'kvd_archive_public_fallback_v1';
const PUBLIC_LS_MAX_CHARS = 1_600_000; // ~3.2 MB UTF-16, safely inside browser 5 MB localStorage quota

export const ARCHIVE_CACHE_TTL_MS = 60 * 60 * 1000;

export type ArchiveCacheKey = 'public' | 'admin';

export interface CachedArchiveSnapshot {
  key: ArchiveCacheKey;
  categories: Category[];
  albums: Album[];
  photographs: Photograph[];
  cachedAt: number;
}

interface CachedVideoRecord {
  url: string;
  blob: Blob;
  cachedAt: number;
}

function readPublicLocalStorageFallback(allowStale: boolean): CachedArchiveSnapshot | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(PUBLIC_LS_FALLBACK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedArchiveSnapshot>;
    if (
      !parsed ||
      !Array.isArray(parsed.categories) ||
      !Array.isArray(parsed.albums) ||
      !Array.isArray(parsed.photographs) ||
      typeof parsed.cachedAt !== 'number'
    ) {
      return null;
    }
    if (!allowStale && Date.now() - parsed.cachedAt > ARCHIVE_CACHE_TTL_MS) {
      return null;
    }
    return {
      key: 'public',
      categories: parsed.categories,
      albums: parsed.albums,
      photographs: parsed.photographs,
      cachedAt: parsed.cachedAt,
    };
  } catch {
    return null;
  }
}

function writePublicLocalStorageFallback(payload: CachedArchiveSnapshot): void {
  try {
    if (typeof window === 'undefined') return;
    const baseEnvelope = JSON.stringify({
      ...payload,
      photographs: [],
    });
    if (baseEnvelope.length > PUBLIC_LS_MAX_CHARS) {
      return;
    }

    let runningChars = baseEnvelope.length;
    const keptPhotos: Photograph[] = [];
    for (const photo of payload.photographs) {
      const serializedItem = JSON.stringify(photo);
      const addedChars = serializedItem.length + (keptPhotos.length > 0 ? 1 : 0);
      if (runningChars + addedChars > PUBLIC_LS_MAX_CHARS) {
        break;
      }
      keptPhotos.push(photo);
      runningChars += addedChars;
    }

    if (keptPhotos.length > 0 || payload.albums.length > 0) {
      window.localStorage.setItem(
        PUBLIC_LS_FALLBACK_KEY,
        JSON.stringify({
          ...payload,
          photographs: keptPhotos,
        })
      );
    }
  } catch {
    // Ignore localStorage quota limits; IndexedDB holds full dataset
  }
}

function openArchiveDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
          db.createObjectStore(SNAPSHOT_STORE, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(VIDEO_STORE)) {
          db.createObjectStore(VIDEO_STORE, { keyPath: 'url' });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
        };
        resolve(db);
      };
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function readArchiveSnapshotCache(
  key: ArchiveCacheKey,
  allowStale = false
): Promise<CachedArchiveSnapshot | null> {
  const db = await openArchiveDb();
  if (!db) {
    return key === 'public' || allowStale
      ? readPublicLocalStorageFallback(allowStale)
      : null;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
      const store = tx.objectStore(SNAPSHOT_STORE);
      const req = store.get(key);
      req.onsuccess = () => {
        const record = req.result as CachedArchiveSnapshot | undefined;
        if (!record || !Array.isArray(record.photographs)) {
          resolve(
            key === 'public' || allowStale
              ? readPublicLocalStorageFallback(allowStale)
              : null
          );
          return;
        }
        if (!allowStale && Date.now() - record.cachedAt > ARCHIVE_CACHE_TTL_MS) {
          resolve(null);
          return;
        }
        resolve(record);
      };
      req.onerror = () =>
        resolve(
          key === 'public' || allowStale
            ? readPublicLocalStorageFallback(allowStale)
            : null
        );
    } catch {
      resolve(
        key === 'public' || allowStale
          ? readPublicLocalStorageFallback(allowStale)
          : null
      );
    }
  });
}

export async function writeArchiveSnapshotCache(
  key: ArchiveCacheKey,
  data: {
    categories: Category[];
    albums: Album[];
    photographs: Photograph[];
    cachedAt?: number;
  }
): Promise<void> {
  const payload: CachedArchiveSnapshot = {
    key,
    categories: data.categories,
    albums: data.albums,
    photographs: data.photographs,
    cachedAt: data.cachedAt ?? Date.now(),
  };

  if (key === 'public') {
    writePublicLocalStorageFallback(payload);
  }

  const db = await openArchiveDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
      const store = tx.objectStore(SNAPSHOT_STORE);
      store.put(payload);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearArchiveSnapshotCache(key?: ArchiveCacheKey): Promise<void> {
  if (!key || key === 'public') {
    try {
      window.localStorage.removeItem(PUBLIC_LS_FALLBACK_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  const db = await openArchiveDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
      const store = tx.objectStore(SNAPSHOT_STORE);
      if (key) {
        store.delete(key);
      } else {
        store.clear();
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function readCachedVideoBlob(url: string): Promise<Blob | null> {
  const db = await openArchiveDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(VIDEO_STORE, 'readonly');
      const store = tx.objectStore(VIDEO_STORE);
      const req = store.get(url);
      req.onsuccess = () => {
        const record = req.result as CachedVideoRecord | undefined;
        if (!record || !(record.blob instanceof Blob)) {
          resolve(null);
          return;
        }
        resolve(record.blob);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeCachedVideoBlob(url: string, blob: Blob): Promise<void> {
  const db = await openArchiveDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(VIDEO_STORE, 'readwrite');
      const store = tx.objectStore(VIDEO_STORE);
      const payload: CachedVideoRecord = {
        url,
        blob,
        cachedAt: Date.now(),
      };
      store.put(payload);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteCachedVideoBlob(url: string): Promise<void> {
  const db = await openArchiveDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(VIDEO_STORE, 'readwrite');
      const store = tx.objectStore(VIDEO_STORE);
      store.delete(url);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
