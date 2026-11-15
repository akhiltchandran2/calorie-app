"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { feedback, haptic, play, pullTick } from "@/lib/feedback";

// Pull down at the top of the page to refresh. The indicator is the app icon:
// its arc fills as you pull, clicks rise in pitch, it "locks" with a haptic at
// the threshold, and spins while refreshing.
//
// It is also the app's scroll container. The page itself never scrolls, so
// the fixed tab bar cannot drift with the content: iPad home-screen apps can
// move position:fixed elements along with a scrolling document.
const THRESHOLD = 72; // px of (resisted) pull needed to refresh
const MAX = 120;

export default function PullToRefresh({
  onRefresh,
  children,
}: {
  onRefresh: () => Promise<void>;
  children: ReactNode;
}) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const state = useRef({
    startX: 0,
    startY: 0,
    active: false,
    decided: false,
    step: 0,
    armed: false,
    pull: 0,
  });
  const busy = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  const refreshRef = useRef(onRefresh);
  useEffect(() => {
    refreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    const s = state.current;
    const scrolled = () => (scroller.current?.scrollTop ?? 0) > 0;
    const reset = () => {
      s.active = false;
      s.pull = 0;
      setDragging(false);
      setPull(0);
    };
    const onStart = (e: TouchEvent) => {
      if (busy.current || e.touches.length !== 1 || scrolled()) return;
      // Not inside sheets, dialogs, the camera or other overlays.
      if ((e.target as Element).closest("[role=dialog], .fixed")) return;
      s.startX = e.touches[0].clientX;
      s.startY = e.touches[0].clientY;
      s.active = true;
      s.decided = false;
      s.step = 0;
      s.armed = false;
    };
    const onMove = (e: TouchEvent) => {
      if (!s.active) return;
      const dx = e.touches[0].clientX - s.startX;
      const dy = e.touches[0].clientY - s.startY;
      if (!s.decided) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        s.decided = true;
        // Only a downward, mostly vertical drag from the very top is a pull.
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) || scrolled()) return reset();
        setDragging(true);
      }
      e.preventDefault(); // stop the page from scrolling or bouncing while pulling
      const next = Math.min(MAX, Math.max(0, dy * 0.5));
      s.pull = next;
      setPull(next);
      const progress = Math.min(1, next / THRESHOLD);
      const step = Math.floor(progress * 5);
      if (step > s.step) pullTick(progress);
      s.step = step;
      if (progress >= 1 && !s.armed) {
        s.armed = true;
        play("toggle");
        haptic(12);
      } else if (progress < 1 && s.armed) s.armed = false;
    };
    const onEnd = async () => {
      if (!s.active) return;
      const ready = s.pull >= THRESHOLD;
      s.active = false;
      setDragging(false);
      if (!ready) return setPull(0);
      busy.current = true;
      setRefreshing(true);
      setPull(THRESHOLD * 0.8);
      play("whoosh");
      try {
        // Hold the spinner briefly so a fast refresh still reads as one.
        await Promise.all([refreshRef.current(), new Promise((r) => setTimeout(r, 650))]);
        feedback("refreshed", 8);
      } finally {
        busy.current = false;
        setRefreshing(false);
        setPull(0);
      }
    };
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", reset);
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", reset);
    };
  }, []);

  const progress = Math.min(1, pull / THRESHOLD);
  const visible = pull > 0 || refreshing;
  return (
    <>
      <div
        aria-hidden={!refreshing}
        role="status"
        aria-label={refreshing ? "Refreshing" : undefined}
        className="pointer-events-none fixed inset-x-0 z-20 flex justify-center"
        style={{
          top: `calc(env(safe-area-inset-top) + ${Math.max(0, pull - 44)}px)`,
          opacity: visible ? Math.min(1, progress * 1.5) : 0,
          transition: dragging ? "none" : "top 0.3s ease, opacity 0.3s ease",
        }}
      >
        <span className="grid h-10 w-10 place-items-center rounded-full bg-surface shadow-lg">
          <svg
            viewBox="0 0 48 48"
            className={`h-7 w-7 ${refreshing ? "ptr-spin" : ""}`}
            style={refreshing ? undefined : { transform: `rotate(${progress * 270}deg)` }}
          >
            <circle cx="24" cy="24" r="17" fill="none" stroke="var(--surface-2)" strokeWidth="5" />
            <circle
              cx="24"
              cy="24"
              r="17"
              fill="none"
              stroke="var(--brand)"
              strokeWidth="5"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={`${refreshing ? 70 : progress * 80} 100`}
              transform="rotate(-90 24 24)"
            />
            <circle
              cx="24"
              cy="24"
              r="5"
              fill="var(--brand)"
              style={{
                transformOrigin: "24px 24px",
                transform: `scale(${progress >= 1 || refreshing ? 1 : 0})`,
                transition: "transform 0.25s cubic-bezier(0.34, 1.7, 0.64, 1)",
              }}
            />
          </svg>
        </span>
      </div>
      <div ref={scroller} data-scroller className="h-dvh overflow-y-auto overscroll-y-contain">
        <div
          className="relative flex min-h-full flex-col"
          style={{
            transform: pull ? `translateY(${pull}px)` : undefined,
            transition: dragging ? "none" : "transform 0.35s cubic-bezier(0.2, 0.9, 0.3, 1)",
          }}
        >
          {children}
        </div>
      </div>
    </>
  );
}
