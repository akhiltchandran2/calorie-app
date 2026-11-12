import { AnalysisSchema } from "@/lib/nutrition";
import { geminiJson, requireUser } from "@/lib/server";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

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
  const denied = await requireUser(req);
  if (denied) return denied;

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

  const result = await geminiJson(
    [
      { inlineData: { mimeType: "image/jpeg", data: image } },
      { text: note ? `Note from user: ${note}` : "Analyze this meal." },
    ],
    SYSTEM,
    AnalysisSchema,
  );
  if ("response" in result) return result.response;
  const analysis = result.data;

  // Clamp model numbers into sane ranges before the client sees them.
  analysis.items = analysis.items.map((it) => ({
    ...it,
    box: it.box.map((coordinate) => Math.min(1000, Math.max(0, Math.round(coordinate)))),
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
