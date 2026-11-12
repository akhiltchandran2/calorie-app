"use client";

import { useEffect, useSyncExternalStore } from "react";

// One app-wide snackbar for every in-app message: confirmations, errors and
// the "new version" prompt. Call snack() from anywhere; <Snackbar /> (in the
// app shell) shows the newest one.
export type SnackKind = "success" | "error" | "info" | "update";
export type Snack = {
  id: number;
  message: string;
  kind: SnackKind;
  action?: { label: string; onClick: () => void };
  duration: number | null; // ms; null stays until dismissed
};

let current: Snack | null = null;
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const DEFAULT_MS: Record<SnackKind, number | null> = { success: 3200, info: 4000, error: 6000, update: null };

export function snack(
  message: string,
  options: { kind?: SnackKind; action?: Snack["action"]; duration?: number | null } = {},
) {
  const kind = options.kind ?? "success";
  current = {
    id: nextId++,
    message,
    kind,
    action: options.action,
    duration: options.duration === undefined ? DEFAULT_MS[kind] : options.duration,
  };
  emit();
  return current.id;
}
export const snackError = (message: string, action?: Snack["action"]) =>
  snack(message, { kind: "error", action });

export function dismissSnack(id?: number) {
  if (!current || (id !== undefined && current.id !== id)) return;
  current = null;
  emit();
}

export function useSnack(): Snack | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
    () => null,
  );
}

// For components that keep an error string in state: show each new error as
// a snackbar instead of inline text.
export function useSnackError(error: string | null | undefined, action?: Snack["action"]) {
  useEffect(() => {
    if (error) snackError(error, action);
    // the action is recreated each render; showing once per error is intended
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);
}
