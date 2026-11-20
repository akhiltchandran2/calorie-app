import type { Analysis } from "@/lib/nutrition";

// Photos waiting to be analysed: taken offline, or whose analysis failed for
// a reason that may pass (no connection, busy AI). analysis is set once a
// later try succeeds, so the meal is ready to review and log.
export type QueuedPhoto = {
  id: string;
  blob: Blob;
  mealType?: string;
  createdAt: number;
  analysis?: Analysis;
};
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
export async function queuePhoto(blob: Blob, mealType?: string): Promise<string | null> {
  const id = crypto.randomUUID();
  try {
    await run("readwrite", (store) => store.put({ id, blob, mealType, createdAt: Date.now() }));
    return id;
  } catch {
    // Private browsing can disable persistent storage; queuing is best effort.
    return null;
  }
}

export async function saveQueuedAnalysis(item: QueuedPhoto, analysis: Analysis): Promise<void> {
  try {
    await run("readwrite", (store) => store.put({ ...item, analysis }));
  } catch {
    // Best effort: the photo stays queued and is analysed again next time.
  }
}

export async function getQueued(): Promise<QueuedPhoto[]> {
  try {
    return (await run("readonly", (store) => store.getAll())) as QueuedPhoto[];
  } catch {
    return [];
  }
}

export async function removeQueued(id: string): Promise<void> {
  try {
    await run("readwrite", (store) => store.delete(id));
  } catch {
    // Best effort, matching queuePhoto's private-mode behavior.
  }
}
