import type { Analysis } from "@/lib/nutrition";

// Photos waiting to be analysed: taken offline, or whose analysis failed for
// a reason that may pass (no connection, busy AI). analysis is set once a
// later try succeeds, so the meal is ready to review and log. blob is null
// if the stored photo can no longer be read; the analysis still works.
export type QueuedPhoto = {
  id: string;
  blob: Blob | null;
  mealType?: string;
  day?: string; // YYYY-MM-DD the meal belongs to, when not today
  createdAt: number;
  analysis?: Analysis;
};

// Stored as bytes, not a Blob: iOS Safari can lose Blobs kept in IndexedDB,
// which left a queued meal opening on a black screen. Older records still
// hold a Blob.
type StoredPhoto = Omit<QueuedPhoto, "blob"> & { bytes?: ArrayBuffer; type?: string; blob?: Blob };

async function toQueued({ bytes, type, blob, ...rest }: StoredPhoto): Promise<QueuedPhoto> {
  if (bytes) return { ...rest, blob: new Blob([bytes], { type: type || "image/jpeg" }) };
  try {
    return { ...rest, blob: blob ? new Blob([await blob.arrayBuffer()], { type: blob.type }) : null };
  } catch {
    return { ...rest, blob: null };
  }
}

const DB_NAME = "snap-and-track-offline";
const STORE = "photos";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = operation(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

// Returns the new id, or null if the photo couldn't be stored.
export async function queuePhoto(blob: Blob, mealType?: string, day?: string): Promise<string | null> {
  const id = crypto.randomUUID();
  try {
    const record: StoredPhoto = {
      id,
      bytes: await blob.arrayBuffer(),
      type: blob.type,
      mealType,
      day,
      createdAt: Date.now(),
    };
    await run("readwrite", (store) => store.put(record));
    return id;
  } catch {
    // Private browsing can disable persistent storage; queuing is best effort.
    return null;
  }
}

export async function getQueued(): Promise<QueuedPhoto[]> {
  try {
    const records = (await run("readonly", (store) => store.getAll())) as StoredPhoto[];
    return await Promise.all(records.map(toQueued));
  } catch {
    return [];
  }
}

export async function saveQueuedAnalysis(item: QueuedPhoto, analysis: Analysis): Promise<void> {
  try {
    const { blob, ...rest } = item;
    const record: StoredPhoto = {
      ...rest,
      analysis,
      ...(blob ? { bytes: await blob.arrayBuffer(), type: blob.type } : {}),
    };
    await run("readwrite", (store) => store.put(record));
  } catch {
    // Best effort: the photo stays queued and is analysed again next time.
  }
}

export async function removeQueued(id: string): Promise<void> {
  try {
    await run("readwrite", (store) => store.delete(id));
  } catch {
    // Best effort, matching queuePhoto's private-mode behavior.
  }
}
