"use client";

import { useEffect, useState } from "react";

// Window size in CSS pixels. Starts from the real window on the client, so the first
// frame doesn't lay out sheets against a 0 x 0 window and then jump.
export function useViewport() {
  const [size, setSize] = useState(() =>
    typeof window === "undefined" ? { w: 0, h: 0 } : { w: window.innerWidth, h: window.innerHeight },
  );
  useEffect(() => {
    const update = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return size;
}
