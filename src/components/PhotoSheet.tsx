"use client";

import { useRef, useState, type ReactNode } from "react";
import type { DraftItem } from "@/lib/nutrition";

// Full-screen photo review: the photo fills the space above a draggable
// bottom sheet, with a pin on each detected food.

export type Snap = "peek" | "half" | "full";

export function snapHeights(vh: number) {
  return {
    peek: Math.min(vh * 0.6, Math.max(250, vh * 0.36)),
    half: vh * 0.62,
    full: vh - 72, // keeps the top bar above the sheet
  };
}

// Sheet height for a snap point, live-updated while it is dragged.
export function useSheet(vh: number) {
  const [snap, setSnap] = useState<Snap>("peek");
  const [dragH, setDragH] = useState<number | null>(null);
  const drag = useRef<{ y: number; h: number; t: number; moved: boolean } | null>(null);
  const heights = snapHeights(vh);
  const height = dragH ?? heights[snap];

  const handlers = {
    onPointerDown(e: React.PointerEvent) {
      // The grab handle is a button but still drags; other controls keep their taps.
      if ((e.target as HTMLElement).closest("input,textarea,select,a,button:not([data-drag])")) return;
      drag.current = { y: e.clientY, h: height, t: e.timeStamp, moved: false };
    },
    onPointerMove(e: React.PointerEvent) {
      const d = drag.current;
      if (!d) return;
      const dy = e.clientY - d.y;
      if (!d.moved && Math.abs(dy) > 6) {
        d.moved = true;
        // Capture only once it is a drag, so a plain tap still clicks the handle.
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // pointer already gone; the drag still works while it stays over the handle
        }
      }
      if (d.moved) setDragH(Math.min(heights.full, Math.max(heights.peek * 0.75, d.h - dy)));
    },
    onPointerUp(e: React.PointerEvent) {
      const d = drag.current;
      drag.current = null;
      if (!d) return;
      setDragH(null);
      if (!d.moved) return; // a tap: the handle's own click toggles
      // A quick flick moves one step in its direction; otherwise snap to the nearest.
      const dy = e.clientY - d.y;
      const velocity = dy / Math.max(1, e.timeStamp - d.t);
      const order: Snap[] = ["peek", "half", "full"];
      const h = d.h - dy;
      if (Math.abs(velocity) > 0.5) {
        const nearest = order.reduce((a, b) =>
          Math.abs(heights[b] - d.h) < Math.abs(heights[a] - d.h) ? b : a,
        );
        const i = order.indexOf(nearest) + (velocity < 0 ? 1 : -1);
        setSnap(order[Math.min(2, Math.max(0, i))]);
      } else {
        setSnap(order.reduce((a, b) => (Math.abs(heights[b] - h) < Math.abs(heights[a] - h) ? b : a)));
      }
    },
    onPointerCancel() {
      drag.current = null;
      setDragH(null);
    },
  };

  return { snap, setSnap, height, dragging: dragH !== null, handlers };
}

export function BottomSheet({
  height,
  dragging,
  handlers,
  snap,
  onToggle,
  header,
  footer,
  children,
  side = false,
}: {
  side?: boolean; // wide screens: a fixed panel on the right instead of a draggable sheet
  height: number;
  dragging: boolean;
  handlers: ReturnType<typeof useSheet>["handlers"];
  snap: Snap;
  onToggle: () => void;
  header: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      className={
        side
          ? "sheet-panel fixed bottom-4 right-4 top-4 z-20 flex w-[420px] flex-col rounded-[28px] bg-background pt-3 shadow-[0_10px_40px_rgb(0_0_0/0.35)]"
          : `sheet-panel fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-lg flex-col rounded-t-[28px] bg-background shadow-[0_-10px_40px_rgb(0_0_0/0.35)] ${
              dragging ? "" : "transition-[height] duration-300 ease-out motion-reduce:transition-none"
            }`
      }
      style={side ? undefined : { height }}
      aria-label="Meal details"
    >
      <div
        className={side ? "shrink-0 px-4 pt-2" : "shrink-0 cursor-grab touch-none select-none px-4 pt-2"}
        {...(side ? {} : handlers)}
      >
        {!side && (
          <button
            type="button"
            data-drag
            onClick={onToggle}
            aria-label={snap === "peek" ? "Expand details" : "Collapse details"}
            aria-expanded={snap !== "peek"}
            className="mx-auto mb-2 block h-5 w-16"
          >
            <span className="mx-auto block h-1.5 w-10 rounded-full bg-muted/40" />
          </button>
        )}
        {header}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pb-4 pt-3">
        {children}
      </div>
      <div className="shrink-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2">{footer}</div>
    </section>
  );
}

type Box = { left: number; top: number; width: number; height: number };

// Photo shown whole (contain) inside the area above the sheet, over a blurred
// copy that fills the screen. Pins sit on each food's box center.
export function PhotoStage({
  photoUrl,
  natural,
  onNatural,
  area,
  offsetTop,
  items,
  active,
  onPin,
}: {
  photoUrl: string;
  natural: { w: number; h: number } | null;
  onNatural: (n: { w: number; h: number }) => void;
  area: { w: number; h: number };
  offsetTop: number; // space kept clear for the top bar
  items: DraftItem[];
  active: string | null;
  onPin: (key: string) => void;
}) {
  let box: Box | null = null;
  if (natural && area.w && area.h) {
    const s = Math.min(area.w / natural.w, area.h / natural.h);
    const width = natural.w * s;
    const height = natural.h * s;
    box = { left: (area.w - width) / 2, top: (area.h - height) / 2, width, height };
  }

  const tagged = items.filter((i) => i.box);
  // Spread labels so they do not overlap: nudge vertically by 12% steps.
  const placed: number[] = [];
  const pins = tagged.map((item) => {
    const [ymin, xmin, ymax, xmax] = item.box!;
    const dotX = (xmin + xmax) / 20;
    const dotY = (ymin + ymax) / 20;
    let y = Math.min(92, Math.max(8, dotY));
    for (let n = 0; n < 8 && placed.some((p) => Math.abs(p - y) < 12); n++) y = y > 50 ? y - 12 : y + 12;
    y = Math.min(92, Math.max(8, y));
    placed.push(y);
    return { item, dotX, dotY, labelY: y, right: dotX < 50 };
  });

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photoUrl}
        alt=""
        aria-hidden
        className="fixed inset-0 h-full w-full scale-110 object-cover opacity-60 blur-2xl"
      />
      <div
        className="fixed left-0 transition-[height] duration-300 ease-out motion-reduce:transition-none"
        style={{ top: offsetTop, height: area.h, width: area.w || "100%" }}
      >
        <div className="absolute" style={box ?? { left: 0, top: 0, width: "100%", height: "100%" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photoUrl}
            alt="Meal photo"
            onLoad={(e) => onNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            className="h-full w-full rounded-2xl object-cover shadow-2xl"
          />
          {box && (
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden
            >
              {pins.map((p, i) => (
                <line
                  key={p.item.key}
                  className="pin-line"
                  pathLength={100}
                  style={{ animationDelay: `${150 + i * 120}ms` }}
                  x1={p.dotX}
                  y1={p.dotY}
                  x2={p.dotX + (p.right ? 6 : -6)}
                  y2={p.labelY}
                  stroke="white"
                  strokeWidth="1.5"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>
          )}
          {box &&
            pins.map((p, i) => {
              const on = active === p.item.key;
              const low = p.item.source === "photo" && p.item.confidence < 0.5;
              return (
                <div key={p.item.key}>
                  <span
                    className={`pin-dot ${on ? "pin-dot-on" : ""}`}
                    style={{ left: `${p.dotX}%`, top: `${p.dotY}%`, animationDelay: `${i * 120}ms` }}
                    aria-hidden
                  />
                  <button
                    type="button"
                    onClick={() => onPin(p.item.key)}
                    aria-label={`${p.item.name}, ${Math.round(p.item.kcal)} kcal. Edit`}
                    className={`pin-label absolute flex max-w-[46%] flex-col rounded-2xl px-3 py-1.5 text-left shadow-lg ${
                      on
                        ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                        : "bg-white/90 text-stone-900 backdrop-blur-md"
                    }`}
                    style={{
                      left: `${p.dotX + (p.right ? 6 : -6)}%`,
                      top: `${p.labelY}%`,
                      transform: `translate(${p.right ? "0" : "-100%"}, -50%)`,
                      animationDelay: `${200 + i * 120}ms`,
                    }}
                  >
                    <span className="truncate text-[11px] leading-tight">{p.item.name}</span>
                    <span className="text-sm font-semibold tabular-nums leading-tight">
                      {low ? "≈" : ""}
                      {Math.round(p.item.kcal)} kcal
                    </span>
                  </button>
                </div>
              );
            })}
        </div>
      </div>
    </>
  );
}
