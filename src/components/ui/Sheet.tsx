"use client";
import { useEffect, useRef, type ReactNode } from "react";
import Icon from "./Icon";
import { lockScroll } from "@/lib/scrollLock";

export default function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  // Callers pass a new onClose on every render. Reading it from a ref keeps the focus
  // effect below from re-running on each keystroke, which used to pull focus out of
  // the field being typed in and close the keyboard.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  // Keep the page behind the sheet still.
  useEffect(() => (open ? lockScroll() : undefined), [open]);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const node = panel.current;
    const focusables = () =>
      Array.from(
        node?.querySelectorAll<HTMLElement>(
          'button:not([disabled]),a[href],input:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
    focusables()[0]?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeRef.current();
        return;
      }
      if (e.key === "Tab") {
        const all = focusables();
        if (!all.length) return;
        const first = all[0],
          last = all[all.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, [open]);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center overscroll-contain bg-black/40"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        className="fade-up flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-[2rem] bg-background px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 shadow-2xl md:mb-6 md:rounded-[2rem]"
      >
        <div className="mx-auto mb-5 h-1 w-10 shrink-0 rounded-full bg-muted/30" />
        <header className="mb-4 flex shrink-0 items-center justify-between">
          <h2 id="sheet-title" className="text-lg font-extrabold">
            {title}
          </h2>
          <button onClick={onClose} aria-label="Close" className="btn-ghost">
            <Icon name="close" />
          </button>
        </header>
        {/* A tall sheet scrolls inside itself, never the page. */}
        <div className="-mx-1 min-h-0 overflow-y-auto overscroll-contain px-1">{children}</div>
      </section>
    </div>
  );
}
