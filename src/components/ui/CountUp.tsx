"use client";

import { useEffect, useRef, useState } from "react";
import { motionEnabled } from "@/lib/prefs";

// Animates a number from its last shown value to `value` (easeOutCubic).
// Starts from 0 on first show; `delay` staggers cards that appear together.
export function useCountUp(value: number, duration = 700, delay = 0) {
  const [shown, setShown] = useState(0);
  const shownRef = useRef(0);
  useEffect(() => {
    let frame = 0;
    let timer = 0;
    const from = shownRef.current;
    const set = (v: number) => {
      shownRef.current = v;
      setShown(v);
    };
    if (!motionEnabled() || from === value) {
      frame = requestAnimationFrame(() => set(value));
      return () => cancelAnimationFrame(frame);
    }
    let start: number | undefined;
    const step = (now: number) => {
      start ??= now;
      const t = Math.min(1, (now - start) / duration);
      set(from + (value - from) * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    timer = window.setTimeout(() => (frame = requestAnimationFrame(step)), delay);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [value, duration, delay]);
  return shown;
}

// A counting number. The final value is exposed to screen readers at once.
export default function CountUp({
  value,
  delay,
  format = (n) => Math.round(n).toLocaleString(),
}: {
  value: number;
  delay?: number;
  format?: (n: number) => string;
}) {
  const shown = useCountUp(value, 700, delay);
  return (
    <>
      <span aria-hidden className="tabular-nums">
        {format(shown)}
      </span>
      <span className="sr-only">{format(value)}</span>
    </>
  );
}
