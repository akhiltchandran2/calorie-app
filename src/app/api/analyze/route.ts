import { GoogleGenAI } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AnalysisSchema } from "@/lib/nutrition";

// Server-only. GEMINI_API_KEY never reaches the browser.
const gemini = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
);

// Free tier. Free-tier inputs may be used by Google to improve its products.
// Tried in order. Free-tier models often return 503 "high demand", so a busy
// model falls through to the next one. gemini-3.8-flash timed out and
// gemini-3.6-flash returned 500, gemini-3.5-flash timed out, and
// gemini-2.5-flash-lite is closed to new users in testing (2026-11-11).
// The last entry retries the first model once, since 503s are short-lived.
const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"];
// Errors where another model may succeed: overload, server error, timeout, per-model quota.
const RETRYABLE = new Set([429, 500, 503, 504]);
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

// JSON Schema the model must follow; Zod re-validates the reply below.
const RESPONSE_SCHEMA: Record<string, unknown> = { ...z.toJSONSchema(AnalysisSchema) };
delete RESPONSE_SCHEMA.$schema;

const SYSTEM = `You are a nutrition analyst. Identify every distinct food and drink in the photo and estimate each one's edible weight in grams and its nutrition.
- Use standard food-composition values (USDA-style) for the identified food and the estimated weight.
- Account for visible cooking fat, sauces, and dressings as separate items when they are substantial.
- Judge portion size from plate, cutlery, hands, and packaging in the frame.
- confidence reflects both identity and portion certainty; use below 0.5 when the portion is hard to judge.
- For each food, return box as [ymin, xmin, ymax, xmax] integer coordinates normalized from 0 to 1000 around that food.
- If the user adds a note (for example "cooked in 1 tbsp ghee"), treat it as ground truth.
- If there is no food, set is_food false and return no items.`;

export async function POST(req: Request) {
  // Only signed-in users may use the analysis quota.
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return Response.json({ error: "Not signed in" }, { status: 401 });
  const { data: auth, error: authError } = await supabase.auth.getUser(token);
  if (authError || !auth.user) return Response.json({ error: "Not signed in" }, { status: 401 });

  let body: { image?: unknown; note?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const image = typeof body.image === "string" ? body.image : "";
  const note = typeof body.note === "string" ? body.note.slice(0, 500) : "";
  if (!image || image.length * 0.75 > MAX_IMAGE_BYTES) {
    return Response.json({ error: "Image missing or too large" }, { status: 400 });
  }

  let text: string | undefined;
  let lastStatus: number | undefined;
  for (const model of MODELS) {
    try {
      // generateContent measured ~5s per photo; the Interactions API took ~40s.
      const result = await gemini.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              { inlineData: { mimeType: "image/jpeg", data: image } },
              { text: note ? `Note from user: ${note}` : "Analyze this meal." },
            ],
          },
        ],
        config: {
          systemInstruction: SYSTEM,
          responseMimeType: "application/json",
          responseJsonSchema: RESPONSE_SCHEMA,
          abortSignal: AbortSignal.timeout(25_000),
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
    return Response.json({ error }, { status: lastStatus === 429 ? 429 : 502 });
  }

  let analysis;
  try {
    analysis = AnalysisSchema.parse(JSON.parse(text ?? ""));
  } catch {
    return Response.json(
      { error: "Could not read the analysis. Try again or add items by hand." },
      { status: 502 },
    );
  }

  // Clamp model numbers into sane ranges before the client sees them.
  analysis.items = analysis.items.map((it) => ({
    ...it,
    box: it.box.map((coordinate) => Math.min(1000, Math.max(0, Math.round(coordinate)))) as [
      number,
      number,
      number,
      number,
    ],
    grams: Math.max(0, it.grams),
    kcal: Math.max(0, it.kcal),
    protein_g: Math.max(0, it.protein_g),
    carbs_g: Math.max(0, it.carbs_g),
    fat_g: Math.max(0, it.fat_g),
    fiber_g: Math.max(0, it.fiber_g),
    sugar_g: Math.max(0, it.sugar_g),
    sodium_mg: Math.max(0, it.sodium_mg),
    confidence: Math.min(1, Math.max(0, it.confidence)),
  }));
  return Response.json(analysis);
}
