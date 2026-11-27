// Server-only helpers shared by the API routes (import only from src/app/api).
// Keys used here never reach the browser.
import { GoogleGenAI, type Part } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { MODEL_HEADER, isModelId } from "@/lib/models";
import { AnalysisSchema, type Analysis } from "@/lib/nutrition";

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
// The last entry retries the first model once, since overloads can be short-lived.
const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"];
// Errors where another model may succeed: overload, server error, timeout, rate limit.
const RETRYABLE = new Set([429, 500, 503, 504]);

function errorText(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const details = (err as Error & { details?: unknown }).details;
  return `${err.message} ${details ? JSON.stringify(details) : ""}`;
}

function retryAfterSeconds(err: unknown): number | undefined {
  const message = errorText(err);
  const retryDelay = message.match(/retryDelay["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)\s*(s|ms)?/i);
  if (retryDelay) {
    const value = Number(retryDelay[1]) * (retryDelay[2]?.toLowerCase() === "ms" ? 0.001 : 1);
    return Math.max(1, Math.ceil(value));
  }
  const retryInfo = (err as { headers?: Headers }).headers?.get?.("retry-after");
  if (retryInfo) {
    const seconds = Number(retryInfo);
    if (Number.isFinite(seconds)) return Math.max(1, Math.ceil(seconds));
    const dateSeconds = Math.ceil((Date.parse(retryInfo) - Date.now()) / 1000);
    if (Number.isFinite(dateSeconds) && dateSeconds > 0) return dateSeconds;
  }
  return undefined;
}

// Calls Gemini for JSON matching `schema`, with model fallback, and validates
// the reply with Zod. Returns the parsed value, or an error response to send.
export async function geminiJson<T>(
  parts: Part[],
  system: string,
  schema: z.ZodType<T>,
  timeoutMs = 25_000,
  req?: Request, // reads the model picked in Settings from its header
): Promise<{ data: T } | { response: Response }> {
  // A chosen model goes first; the default list still backs it up when busy.
  const picked = req?.headers.get(MODEL_HEADER);
  const models = isModelId(picked) && picked !== "auto" ? [picked, ...MODELS] : MODELS;
  const jsonSchema: Record<string, unknown> = { ...z.toJSONSchema(schema) };
  delete jsonSchema.$schema;

  let text: string | undefined;
  let lastStatus: number | undefined;
  let lastError: unknown;
  let quotaRetryAfter: number | undefined;
  for (const [index, model] of models.entries()) {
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
      lastError = err;
      const isTimeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      lastStatus = isTimeout ? 504 : (err as { status?: number }).status;
      const description = errorText(err);
      const isQuota = lastStatus === 429 && /RESOURCE_EXHAUSTED|quota/i.test(description);
      const perModelQuota =
        isQuota && /model.{0,30}(limit|quota)|(limit|quota).{0,30}model/i.test(description);
      if (isQuota && !perModelQuota) {
        quotaRetryAfter = retryAfterSeconds(err);
        break;
      }
      console.error("Gemini API error", model, lastStatus, description.slice(0, 200));
      // A model picked in Settings may be retired or not open to this key:
      // whatever its error, fall back to the default models.
      const pickedFailed = index === 0 && models !== MODELS;
      if (!pickedFailed && (lastStatus === undefined || !RETRYABLE.has(lastStatus))) break;
    }
  }
  if (text === undefined) {
    const quotaExhausted = lastStatus === 429 && /RESOURCE_EXHAUSTED|quota/i.test(errorText(lastError));
    const error = quotaExhausted
      ? "Daily free AI limit reached. Try again later, or add the meal by hand."
      : lastStatus === 503 || lastStatus === 504
        ? "Gemini is busy right now. Try again in a minute, or add items by hand."
        : "Analysis service error. Try again.";
    const headers =
      quotaExhausted && quotaRetryAfter ? { "Retry-After": String(quotaRetryAfter) } : undefined;
    return {
      response: Response.json({ error }, { status: quotaExhausted ? 429 : 502, headers }),
    };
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

// Which pickable models answer right now: a one-word request to each, in
// parallel. A model that errors or takes over 8s counts as unavailable.
export async function availableModels(ids: readonly string[]): Promise<string[]> {
  const results = await Promise.all(
    ids.map((model) =>
      gemini.models
        .generateContent({
          model,
          contents: [{ role: "user", parts: [{ text: "Reply with OK." }] }],
          config: { abortSignal: AbortSignal.timeout(8_000) },
        })
        .then(() => true)
        .catch((err) => {
          console.error("Gemini model check failed", model, errorText(err).slice(0, 200));
          return false;
        }),
    ),
  );
  return ids.filter((_, i) => results[i]);
}

const DESCRIBE_SYSTEM = `Turn the user's typed or spoken description of a meal into a nutrition analysis.
- Identify each distinct food and drink and estimate edible grams and nutrition using standard food-composition values.
- Use realistic Indian serving sizes. Kerala and South Indian dishes are common: recognize dishes such as puttu, appam, idiyappam, dosa, idli, sambar, avial, thoran, fish curry, and matta rice.
- Interpret counts and household portions naturally (for example, 2 idlis or one cup of rice).
- Items have no photo, so every box must be [0,0,0,0].
- confidence reflects both identity and portion certainty; use below 0.5 when uncertain.
- Return is_food false and no items when the description does not describe food.`;

// Turns a typed or spoken meal description into items with nutrition, with
// numbers clamped to sane ranges. Used by /api/describe and the Claude connector.
export async function describeMeal(
  parts: Part[],
  req?: Request,
): Promise<{ data: Analysis } | { response: Response }> {
  const result = await geminiJson(parts, DESCRIBE_SYSTEM, AnalysisSchema, undefined, req);
  if ("response" in result) return result;
  const analysis = result.data;
  analysis.items = analysis.items.map((it) => ({
    ...it,
    box: [0, 0, 0, 0],
    grams: Math.min(5000, Math.max(0, it.grams)),
    kcal: Math.max(0, it.kcal),
    protein_g: Math.max(0, it.protein_g),
    carbs_g: Math.max(0, it.carbs_g),
    fat_g: Math.max(0, it.fat_g),
    fiber_g: Math.max(0, it.fiber_g),
    sugar_g: Math.max(0, it.sugar_g),
    sodium_mg: Math.max(0, it.sodium_mg),
    confidence: Math.min(1, Math.max(0, it.confidence)),
  }));
  return { data: analysis };
}
