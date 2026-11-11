"use client";

import { useEffect, useState } from "react";

const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";
const CHECK_EVERY_MS = 5 * 60 * 1000;

// A home-screen app on iOS stays suspended in memory, so it keeps showing the
// old version after a deploy. This checks the live version whenever the app
// comes back to the foreground (and every 5 minutes while open) and returns
// true once a newer deploy is live.
export function useUpdateAvailable(): boolean {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (BUILD_ID === "dev") return; // local dev: hot reload already covers this
    let stopped = false;

    async function check() {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        const { version } = (await res.json()) as { version?: string };
        if (!stopped && version && version !== "dev" && version !== BUILD_ID) setAvailable(true);
      } catch {
        // offline or transient error: try again on the next check
      }
    }

    const timer = window.setInterval(check, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", check);
    void check();
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  return available;
}
