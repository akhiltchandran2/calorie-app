import { AnalysisSchema } from "@/lib/nutrition";
import { geminiJson, requireUser } from "@/lib/server";

const MAX_AUDIO_BYTES = 1.5 * 1024 * 1024;
const SYSTEM = `Turn the user's typed or spoken description of a meal into a nutrition analysis.
- Identify each distinct food and drink and estimate edible grams and nutrition using standard food-composition values.
- Use realistic Indian serving sizes. Kerala and South Indian dishes are common: recognize dishes such as puttu, appam, idiyappam, dosa, idli, sambar, avial, thoran, fish curry, and matta rice.
- Interpret counts and household portions naturally (for example, 2 idlis or one cup of rice).
- Items have no photo, so every box must be [0,0,0,0].
- confidence reflects both identity and portion certainty; use below 0.5 when uncertain.
- Return is_food false and no items when the description does not describe food.`;

export async function POST(req: Request) {
  const denied = await requireUser(req);
  if (denied) return denied;

  let body: { text?: unknown; audio?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const text = typeof body.text === "string" ? body.text.slice(0, 500).trim() : "";
  let audio: { data: string; mimeType: string } | null = null;
  if (body.audio !== undefined) {
    if (!body.audio || typeof body.audio !== "object")
      return Response.json({ error: "Invalid audio" }, { status: 400 });
    const candidate = body.audio as { data?: unknown; mimeType?: unknown };
    if (
      typeof candidate.data !== "string" ||
      typeof candidate.mimeType !== "string" ||
      !candidate.mimeType.startsWith("audio/") ||
      candidate.data.length * 0.75 > MAX_AUDIO_BYTES
    )
      return Response.json({ error: "Audio missing, too large, or unsupported" }, { status: 400 });
    audio = { data: candidate.data, mimeType: candidate.mimeType };
  }
  if (!text && !audio) return Response.json({ error: "Describe what you ate" }, { status: 400 });

  const parts = audio
    ? [
        { inlineData: { mimeType: audio.mimeType, data: audio.data } },
        { text: text ? `Additional meal details: ${text}` : "Analyze the spoken meal description." },
      ]
    : [{ text: `Meal description: ${text}` }];
  const result = await geminiJson(parts, SYSTEM, AnalysisSchema, undefined, req);
  if ("response" in result) return result.response;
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
  return Response.json(analysis);
}
