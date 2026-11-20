"use client";

import { supabase } from "@/lib/supabase";
import { getPref } from "@/lib/prefs";
import { MODEL_HEADER } from "@/lib/models";

// Headers for our API routes: the session token, plus the AI model chosen in
// Settings (the server only accepts models on its allowlist).
export async function apiHeaders(json = true): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const headers: Record<string, string> = {
    authorization: `Bearer ${data.session?.access_token ?? ""}`,
    [MODEL_HEADER]: getPref("aiModel"),
  };
  if (json) headers["content-type"] = "application/json";
  return headers;
}

// The AI models (ids, without "auto") that answered the server's last check.
export async function getAvailableModels(): Promise<string[]> {
  const res = await fetch("/api/models", { headers: await apiHeaders(false) });
  if (!res.ok) throw new Error("Couldn't check the AI models.");
  return ((await res.json()) as { available: string[] }).available;
}
