import { AnalysisSchema } from "@/lib/nutrition";
import { geminiJson, requireUser } from "@/lib/server";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

const SYSTEM = `You are a nutrition analyst. Identify every distinct food and drink in the photo and estimate each one's edible weight in grams and its nutrition.
- This user often eats Kerala and South Indian meals: porotta, appam, puttu, idiyappam, dosa, idli, sambar, avial, thoran, fish curry, beef fry, kappa, and rice. Name dishes specifically rather than generically.
- Count countable pieces (such as idli, dosa, and porotta), use familiar Indian serving sizes, and estimate oil, coconut, and gravy realistically.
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
    undefined,
    req,
  );
  if ("response" in result) return result.response;
  const analysis = result.data;

  // Keep model output within the client and storage bounds before it leaves the server.
  const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));
  const items = analysis.items
    .slice(0, 20)
    .map((it) => {
      const name = it.name.trim().slice(0, 120);
      const box = it.box.map((coordinate) => clamp(Math.round(coordinate), 1000));
      const validBox = box[0] <= box[2] && box[1] <= box[3];
      return {
        ...it,
        name,
        box: validBox ? box : null,
        grams: clamp(it.grams, 5000),
        kcal: clamp(it.kcal, 5000),
        protein_g: clamp(it.protein_g, 1000),
        carbs_g: clamp(it.carbs_g, 1000),
        fat_g: clamp(it.fat_g, 1000),
        fiber_g: clamp(it.fiber_g, 1000),
        sugar_g: clamp(it.sugar_g, 1000),
        sodium_mg: clamp(it.sodium_mg, 50000),
        confidence: clamp(it.confidence, 1),
      };
    })
    .filter((it) => it.name.length > 0);
  return Response.json({ ...analysis, items });
}
