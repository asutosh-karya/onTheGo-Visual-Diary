/**
 * Client-side IndexedDB LRU cache + reference-counted Blob URL manager +
 * batched picture fetcher.
 *
 * Caching hierarchy:
 * 1. In-memory reference-counted Blob URLs (instant, zero decode cost while mounted).
 * 2. IndexedDB LRU store (`keepsake-picture-cache`, capped at 100 entries) so
 *    repeat visits hit MongoDB zero times.
 * 3. Coalesced batch fetch (`POST /api/pictures/batch`, up to 12 hashes) with
 *    fallback to immutable `GET /api/pictures/[hash]`.
 */

import { decodePictureToBlobUrl } from "@/lib/imageCodec";
import type { PictureBlobPayload } from "@/types/memory";

const DB_NAME = "keepsake-picture-cache";
const DB_VERSION = 1;
const STORE_NAME = "pictures";
const MAX_CACHE_ENTRIES = 100;
const BATCH_DEBOUNCE_MS = 30;
const MAX_BATCH_SIZE = 12;

interface CachedPictureRecord {
  hash: string;
  encodedData: string;
  mimeType: "image/webp" | "image/jpeg";
  lastAccessedAt: number;
}

interface BlobUrlEntry {
  url: string;
  refCount: number;
}

const activeBlobUrls = new Map<string, BlobUrlEntry>();
let dbPromise: Promise<IDBDatabase> | null = null;

/**
 * Opens (or creates) the IndexedDB database lazily on the client.
 */
function openCacheDb(): Promise<IDBDatabase> | null {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return null;
  }

  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "hash" });
          store.createIndex("lastAccessedAt", "lastAccessedAt", {
            unique: false,
          });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  return dbPromise;
}

/**
 * Reads a picture from IndexedDB and bumps its `lastAccessedAt` timestamp.
 */
async function getFromIndexedDb(
  hash: string,
): Promise<CachedPictureRecord | null> {
  const dbP = openCacheDb();
  if (!dbP) return null;

  try {
    const db = await dbP;
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(hash);

      getReq.onsuccess = () => {
        const record = getReq.result as CachedPictureRecord | undefined;
        if (!record) {
          resolve(null);
          return;
        }
        record.lastAccessedAt = Date.now();
        store.put(record);
        resolve(record);
      };
      getReq.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

/**
 * Writes a picture into IndexedDB and evicts the least-recently-used entries
 * whenever the store exceeds `MAX_CACHE_ENTRIES`.
 */
export async function saveToPictureCache(
  picture: Pick<PictureBlobPayload, "hash" | "encodedData" | "mimeType">,
): Promise<void> {
  const dbP = openCacheDb();
  if (!dbP) return;

  try {
    const db = await dbP;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const record: CachedPictureRecord = {
        hash: picture.hash,
        encodedData: picture.encodedData,
        mimeType: picture.mimeType,
        lastAccessedAt: Date.now(),
      };
      store.put(record);

      const countReq = store.count();
      countReq.onsuccess = () => {
        const excess = countReq.result - MAX_CACHE_ENTRIES;
        if (excess <= 0) return;

        const index = store.index("lastAccessedAt");
        let deleted = 0;
        const cursorReq = index.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (cursor && deleted < excess) {
            cursor.delete();
            deleted++;
            cursor.continue();
          }
        };
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // IndexedDB failures (e.g. private browsing quota) degrade gracefully.
  }
}

// --- Batched Network Fetcher ---

type PendingResolver = {
  resolve: (record: CachedPictureRecord | null) => void;
};

const pendingQueue = new Map<string, PendingResolver[]>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Flushes queued cache-miss hashes in chunks of 12 using `POST /api/pictures/batch`
 * (or `GET /api/pictures/[hash]` for single requests to benefit from immutable HTTP cache).
 */
async function flushPendingBatch(): Promise<void> {
  flushTimer = null;
  const entries = Array.from(pendingQueue.entries());
  pendingQueue.clear();

  for (let i = 0; i < entries.length; i += MAX_BATCH_SIZE) {
    const chunk = entries.slice(i, i + MAX_BATCH_SIZE);
    const hashes = chunk.map(([hash]) => hash);

    try {
      if (hashes.length === 1) {
        const singleHash = hashes[0];
        const res = await fetch(`/api/pictures/${singleHash}`);
        if (res.ok) {
          const data = (await res.json()) as PictureBlobPayload;
          const record: CachedPictureRecord = {
            hash: data.hash,
            encodedData: data.encodedData,
            mimeType: data.mimeType,
            lastAccessedAt: Date.now(),
          };
          void saveToPictureCache(record);
          chunk[0][1].forEach((p) => p.resolve(record));
        } else {
          chunk[0][1].forEach((p) => p.resolve(null));
        }
        continue;
      }

      const res = await fetch("/api/pictures/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hashes }),
      });

      if (!res.ok) {
        chunk.forEach(([, resolvers]) => resolvers.forEach((p) => p.resolve(null)));
        continue;
      }

      const data = (await res.json()) as {
        pictures: Record<string, PictureBlobPayload>;
      };

      for (const [hash, resolvers] of chunk) {
        const pic = data.pictures[hash];
        if (pic) {
          const record: CachedPictureRecord = {
            hash: pic.hash,
            encodedData: pic.encodedData,
            mimeType: pic.mimeType,
            lastAccessedAt: Date.now(),
          };
          void saveToPictureCache(record);
          resolvers.forEach((p) => p.resolve(record));
        } else {
          resolvers.forEach((p) => p.resolve(null));
        }
      }
    } catch {
      chunk.forEach(([, resolvers]) => resolvers.forEach((p) => p.resolve(null)));
    }
  }
}

function enqueueNetworkFetch(hash: string): Promise<CachedPictureRecord | null> {
  return new Promise((resolve) => {
    const existing = pendingQueue.get(hash);
    if (existing) {
      existing.push({ resolve });
    } else {
      pendingQueue.set(hash, [{ resolve }]);
    }

    if (!flushTimer) {
      flushTimer = setTimeout(() => {
        void flushPendingBatch();
      }, BATCH_DEBOUNCE_MS);
    }
  });
}

/**
 * Acquires a reference-counted Blob URL for the given `pictureHash`.
 * Callers MUST pair every successful `acquirePictureBlobUrl` with `releasePictureBlobUrl`
 * when the component unmounts or leaves the active window to keep mobile RAM flat.
 */
export async function acquirePictureBlobUrl(
  hash: string,
): Promise<string | null> {
  const existing = activeBlobUrls.get(hash);
  if (existing) {
    existing.refCount += 1;
    return existing.url;
  }

  const cached = (await getFromIndexedDb(hash)) ?? (await enqueueNetworkFetch(hash));
  if (!cached) return null;

  // Another caller may have populated the Blob URL while we were awaiting.
  const raced = activeBlobUrls.get(hash);
  if (raced) {
    raced.refCount += 1;
    return raced.url;
  }

  const url = await decodePictureToBlobUrl(cached.encodedData, cached.mimeType);
  activeBlobUrls.set(hash, { url, refCount: 1 });
  return url;
}

/**
 * Decrements the reference count for a Blob URL and revokes it when no longer used.
 */
export function releasePictureBlobUrl(hash: string): void {
  const entry = activeBlobUrls.get(hash);
  if (!entry) return;

  entry.refCount -= 1;
  if (entry.refCount <= 0) {
    URL.revokeObjectURL(entry.url);
    activeBlobUrls.delete(hash);
  }
}
