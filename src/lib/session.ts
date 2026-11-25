"use client";

import { supabase } from "@/lib/supabase";

let started = false;

const isHomeScreenApp = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

// Swaps the session iOS copied into this Home Screen app for one of its own,
// so several Home Screen apps for this site don't sign each other out (see
// /api/auth/fork). Runs once per launch; any failure keeps the current session.
export async function ownSession() {
  if (started || !isHomeScreenApp()) return;
  started = true;
  try {
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    if (!session || (session.expires_at ?? 0) * 1000 < Date.now() + 60_000) return;
    const res = await fetch("/api/auth/fork", {
      method: "POST",
      headers: { authorization: `Bearer ${session.access_token}` },
    });
    if (!res.ok) return;
    const { token_hash } = (await res.json()) as { token_hash: string };
    await supabase.auth.verifyOtp({ token_hash, type: "magiclink" });
  } catch {
    // Offline or not configured: keep using the current session.
  }
}
