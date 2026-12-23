"use client";

import { apiHeaders } from "@/lib/api";
import { blobToBase64 } from "@/lib/image";
import type { Analysis } from "@/lib/nutrition";

// A failed photo analysis. retryable: no connection, a timeout, a busy or
// rate-limited AI model, or a server error. Trying again later may work.
export class AnalysisError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export async function analyzePhoto(photo: Blob, note = ""): Promise<Analysis> {
  let res: Response;
  try {
    res = await fetch("/api/analyze", {
      method: "POST",
      headers: await apiHeaders(),
      body: JSON.stringify({ image: await blobToBase64(photo), note }),
      // Without a limit, a request lost while the app was in the background (or a slow
      // server start) left the Analyzing screen spinning with no way out.
      signal: AbortSignal.timeout(60_000),
    });
  } catch (e) {
    if (e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError"))
      throw new AnalysisError("That took too long.", true);
    throw new AnalysisError("No connection.", true);
  }
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    const retryable = res.status === 408 || res.status === 429 || res.status >= 500;
    throw new AnalysisError(json.error ?? "Analysis failed.", retryable);
  }
  return json as Analysis;
}
