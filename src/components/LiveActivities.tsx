"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { onLiveStart } from "@/lib/live";

// The island engine is large, so it loads only when the first activity
// starts, and the island unmounts again shortly after the last one ends:
// an idle pill would sit at the top of screens without a Dynamic Island.
const Host = dynamic(() => import("@/components/LiveActivityHost"), { ssr: false });
const UNMOUNT_AFTER = 900; // ms, lets the dismiss motion finish

export default function LiveActivities() {
  const [active, setActive] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () =>
      onLiveStart(() => {
        if (idleTimer.current) clearTimeout(idleTimer.current);
        idleTimer.current = null;
        setActive(true);
      }),
    [],
  );
  useEffect(
    () => () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
    },
    [],
  );

  if (!active) return null;
  return (
    <Host
      onIdle={() => {
        if (idleTimer.current) clearTimeout(idleTimer.current);
        idleTimer.current = setTimeout(() => setActive(false), UNMOUNT_AFTER);
      }}
    />
  );
}
