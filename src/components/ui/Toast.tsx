"use client";
import { useEffect } from "react";
import Icon from "./Icon";
export default function Toast({
  message,
  actionLabel,
  onAction,
  onDismiss,
}: {
  message: string | null;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
}) {
  useEffect(() => {
    if (!message) return;
    const id = window.setTimeout(onDismiss, 3600);
    return () => window.clearTimeout(id);
  }, [message, onDismiss]);
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fade-up fixed inset-x-4 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-sm items-center gap-3 rounded-2xl bg-foreground px-4 py-3 text-background shadow-xl"
    >
      <Icon name="check" size={20} />
      <span className="flex-1 font-semibold">{message}</span>
      {actionLabel && onAction && (
        <button onClick={onAction} className="min-h-11 px-2 font-bold text-brand">
          {actionLabel}
        </button>
      )}
    </div>
  );
}
