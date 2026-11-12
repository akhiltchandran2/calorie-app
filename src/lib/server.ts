// Server-only helpers shared by the API routes (import only from src/app/api).
// Keys used here never reach the browser.
import { GoogleGenAI, type Part } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
);

// Returns a 401 response unless the request carries a valid Supabase session.
// Every route that spends a third-party quota calls this first.
export async function requireUser(req: Request): Promise<Response | null> {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return Response.json({ error: "Not signed in" }, { status: 401 });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return Response.json({ error: "Not signed in" }, { status: 401 });
  return null;
}

const gemini = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Free tier. Free-tier inputs may be used by Google to improve its products.
// Tried in order. Free-tier models often return 503 "high demand", so a busy
// model falls through to the next one. gemini-3.8-flash timed out and
// gemini-3.6-flash returned 500, gemini-3.5-flash timed out, and
// gemini-2.5-flash-lite is closed to new users in testing (2026-11-11).
// The last entry retries the first model once, since 503s are short-lived.
const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"];
// Errors where another model may succeed: overload, server error, timeout, per-model quota.
const RETRYABLE = new Set([429, 500, 503, 504]);

// Calls Gemini for JSON matching `schema`, with model fallback, and validates
// the reply with Zod. Returns the parsed value, or an error response to send.
export async function geminiJson<T>(
  parts: Part[],
  system: string,
  schema: z.ZodType<T>,
  timeoutMs = 25_000,
): Promise<{ data: T } | { response: Response }> {
  const jsonSchema: Record<string, unknown> = { ...z.toJSONSchema(schema) };
  delete jsonSchema.$schema;

  let text: string | undefined;
  let lastStatus: number | undefined;
  for (const model of MODELS) {
    try {
      // generateContent measured ~5s per photo; the Interactions API took ~40s.
      const result = await gemini.models.generateContent({
        model,
        contents: [{ role: "user", parts }],
        config: {
          systemInstruction: system,
          responseMimeType: "application/json",
          responseJsonSchema: jsonSchema,
          abortSignal: AbortSignal.timeout(timeoutMs),
        },
      });
      text = result.text;
      break;
    } catch (err) {
      const isTimeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      lastStatus = isTimeout ? 504 : (err as { status?: number }).status;
      console.error(
        "Gemini API error",
        model,
        lastStatus,
        err instanceof Error ? err.message.slice(0, 200) : err,
      );
      if (lastStatus === undefined || !RETRYABLE.has(lastStatus)) break;
    }
  }
  if (text === undefined) {
    const error =
      lastStatus === 429
        ? "Free daily limit reached. Try later or add items by hand."
        : lastStatus === 503 || lastStatus === 504
          ? "Gemini is busy right now. Try again in a minute, or add items by hand."
          : "Analysis service error. Try again.";
    return { response: Response.json({ error }, { status: lastStatus === 429 ? 429 : 502 }) };
  }

  const parsed = schema.safeParse(
    (() => {
      try {
        return JSON.parse(text);
      } catch {
        return undefined;
      }
    })(),
  );
  if (!parsed.success) {
    return {
      response: Response.json(
        { error: "Could not read the analysis. Try again or add items by hand." },
        { status: 502 },
      ),
    };
  }
  return { data: parsed.data };
}
