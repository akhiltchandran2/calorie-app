"use client";

import { snack } from "@/lib/snackbar";

const UNDO_MS = 5000;
const pending = new Set<() => Promise<void>>();
// Deletes that have started but not finished, so a reload can wait for them.
const inFlight = new Set<Promise<void>>();

// Deletes after a short grace period with an Undo button, instead of asking
// "Are you sure?" first. The caller hides the item right away; onUndo puts it
// back. If the app is hidden or closed during the grace period, the delete
// runs then, so nothing is left half-done.
export function deleteWithUndo(
  message: string,
  run: () => Promise<void>,
  { onUndo, onDone, onError }: { onUndo: () => void; onDone?: () => void; onError?: (e: unknown) => void },
) {
  let settled = false;
  const commit = async () => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    pending.delete(commit);
    const job = (async () => {
      try {
        await run();
        onDone?.();
      } catch (e) {
        onUndo(); // it's still there, so show it again
        onError?.(e);
      }
    })();
    inFlight.add(job);
    try {
      await job;
    } finally {
      inFlight.delete(job);
    }
  };
  const timer = setTimeout(() => void commit(), UNDO_MS + 300);
  pending.add(commit);
  snack(message, {
    kind: "info",
    duration: UNDO_MS,
    action: {
      label: "Undo",
      onClick: () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        pending.delete(commit);
        onUndo();
      },
    },
  });
}

// Runs every waiting delete now and resolves once all of them have finished.
// Called before an update reload so the reload can't cut a delete off midway.
export async function flushPendingDeletes() {
  pending.forEach((commit) => void commit());
  await Promise.allSettled([...inFlight]);
}

if (typeof window !== "undefined") {
  const flush = () => pending.forEach((commit) => void commit());
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
}
