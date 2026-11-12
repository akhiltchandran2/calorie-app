export type QueuedPhoto = { id: string; blob: Blob; mealType?: string; createdAt: number };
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

export async function queuePhoto(blob: Blob, mealType?: string): Promise<void> {
  try {
    await run("readwrite", (store) =>
      store.put({ id: crypto.randomUUID(), blob, mealType, createdAt: Date.now() }),
    );
  } catch {
    // Private browsing can disable persistent storage; queuing is best effort.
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
