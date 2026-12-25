"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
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
  // Each sheet names itself; a sheet opened from another one must not borrow its title.
  const titleId = useId();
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
  // Drag the top of the sheet down to close it, like a native sheet. Only the handle
  // area drags, so lists inside the sheet still scroll.
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  const onDragStart = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" || (e.target as HTMLElement).closest("button")) return;
    drag.current = { y: e.clientY, t: performance.now(), dy: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onDragMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const node = panel.current;
    if (!d || !node) return;
    d.dy = Math.max(0, e.clientY - d.y);
    node.style.transition = "none";
    node.style.transform = `translateY(${d.dy}px)`;
  };
  const onDragEnd = () => {
    const d = drag.current;
    const node = panel.current;
    drag.current = null;
    if (!d || !node) return;
    const speed = d.dy / Math.max(1, performance.now() - d.t);
    if (d.dy > 120 || (d.dy > 40 && speed > 0.6)) {
      closeRef.current();
      return;
    }
    node.style.transition = "transform 0.2s ease";
    node.style.transform = "";
  };
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center overscroll-contain bg-black/50"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="fade-up flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-[2rem] bg-background ring-1 ring-border px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 shadow-2xl md:mb-6 md:rounded-[2rem]"
      >
        <div
          className="-mx-5 -mt-4 shrink-0 touch-none px-5 pt-4"
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
        >
          <div className="mx-auto mb-5 h-1 w-10 shrink-0 rounded-full bg-muted/30" aria-hidden />
          <header className="mb-4 flex shrink-0 items-center justify-between">
            <h2 id={titleId} className="text-lg font-extrabold">
              {title}
            </h2>
            <button onClick={onClose} aria-label="Close" className="btn-ghost">
              <Icon name="close" />
            </button>
          </header>
        </div>
        {/* A tall sheet scrolls inside itself, never the page. */}
        <div className="-mx-1 min-h-0 overflow-y-auto overscroll-contain px-1">{children}</div>
      </section>
    </div>
  );
}
