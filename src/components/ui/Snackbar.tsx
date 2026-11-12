"use client";

import { useEffect, useRef } from "react";
import Icon, { type IconName } from "./Icon";
import { dismissSnack, useSnack, type SnackKind } from "@/lib/snackbar";

const ICONS: Record<SnackKind, IconName> = {
  success: "check",
  error: "warning",
  info: "info",
  update: "sparkle",
};

// Bottom snackbar host. `raised` lifts it above the tab bar or a bottom
// action button. Swipe down or tap the close button to dismiss.
export default function Snackbar({ raised = true }: { raised?: boolean }) {
  const snack = useSnack();
  const startY = useRef<number | null>(null);

  useEffect(() => {
    if (!snack?.duration) return;
    const id = window.setTimeout(() => dismissSnack(snack.id), snack.duration);
    return () => window.clearTimeout(id);
  }, [snack]);

  if (!snack) return null;
  const error = snack.kind === "error";
  return (
    <div
      key={snack.id}
      role={error ? "alert" : "status"}
      aria-live={error ? "assertive" : "polite"}
      onPointerDown={(e) => (startY.current = e.clientY)}
      onPointerUp={(e) => {
        if (startY.current !== null && e.clientY - startY.current > 30) dismissSnack(snack.id);
        startY.current = null;
      }}
      className={`snackbar fixed inset-x-4 z-[90] mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-foreground py-2 pl-4 pr-2 text-background shadow-xl ${
        raised
          ? "bottom-[calc(6.5rem+env(safe-area-inset-bottom))]"
          : "bottom-[max(1rem,env(safe-area-inset-bottom))]"
      }`}
    >
      <Icon
        name={ICONS[snack.kind]}
        size={20}
        filled={error}
        className={`shrink-0 ${error ? "snack-danger" : snack.kind === "update" ? "snack-accent" : ""}`}
      />
      <span className="min-h-11 flex-1 py-2.5 text-sm font-semibold leading-snug">{snack.message}</span>
      {snack.action && (
        <button
          onClick={() => {
            dismissSnack(snack.id);
            snack.action!.onClick();
          }}
          className="snack-accent min-h-11 shrink-0 rounded-xl px-3 text-sm font-bold"
        >
          {snack.action.label}
        </button>
      )}
      <button
        onClick={() => dismissSnack(snack.id)}
        aria-label="Dismiss"
        className="grid h-11 w-9 shrink-0 place-items-center opacity-60"
      >
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
