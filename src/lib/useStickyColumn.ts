"use client";
import { useEffect, useRef } from "react";

// Keeps a .sticky-column's height in --column-h, so its CSS can stick it
// at the top when it fits on screen, or at its bottom edge when it is taller.
export function useStickyColumn<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => el.style.setProperty("--column-h", `${el.offsetHeight}px`));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return ref;
}
