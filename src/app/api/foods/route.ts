import type { FoodSuggestion, Per100 } from "@/lib/foods";
import { requireUser } from "@/lib/server";

// Food name search backed by USDA FoodData Central (free key from
// api.data.gov). Foundation and SR Legacy are generic ingredients; Survey
// (FNDDS) adds common mixed dishes. All values are per 100 g.
// Without USDA_API_KEY this returns no results; history and AI still work.
const USDA_URL = "https://api.nal.usda.gov/fdc/v1/foods/search";

type UsdaFood = {
  description: string;
  dataType: string;
  foodNutrients: { nutrientId: number; value?: number }[];
};

// USDA nutrient IDs; energy and sugar each have an alternate ID by data type.
function toPer100(food: UsdaFood): Per100 | null {
  const n = new Map(food.foodNutrients.map((x) => [x.nutrientId, x.value ?? 0]));
  const kcal = n.get(1008) ?? n.get(2047) ?? n.get(2048);
  if (kcal === undefined) return null;
  return {
    kcal,
    protein_g: n.get(1003) ?? 0,
    fat_g: n.get(1004) ?? 0,
    carbs_g: n.get(1005) ?? 0,
    fiber_g: n.get(1079) ?? 0,
    sugar_g: n.get(2000) ?? n.get(1063) ?? 0,
    sodium_mg: n.get(1093) ?? 0,
    iron_mg: n.has(1089) ? n.get(1089)! : null,
    calcium_mg: n.has(1087) ? n.get(1087)! : null,
    folate_ug: n.has(1190) ? n.get(1190)! : n.has(1177) ? n.get(1177)! : null,
    b12_ug: n.has(1178) ? n.get(1178)! : null,
  };
}

// "Seeds, chia seeds, dried" reads better as "Chia seeds, dried".
function tidy(description: string) {
  const parts = description.split(", ");
  const name =
    parts.length > 1 &&
    /s$/i.test(parts[0]) &&
    parts[1].toLowerCase().includes(parts[0].toLowerCase().slice(0, -1))
      ? parts.slice(1).join(", ")
      : description;
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}

export async function GET(req: Request) {
  const denied = await requireUser(req);
  if (denied) return denied;

  const q = new URL(req.url).searchParams.get("q")?.trim().slice(0, 80) ?? "";
  const key = process.env.USDA_API_KEY;
  if (q.length < 2 || !key) return Response.json({ foods: [] });

  const url = new URL(USDA_URL);
  url.searchParams.set("query", q);
  url.searchParams.set("pageSize", "8");
  url.searchParams.append("dataType", "Foundation");
  url.searchParams.append("dataType", "SR Legacy");
  url.searchParams.append("dataType", "Survey (FNDDS)");
  try {
    // Key goes in a header, not the URL, so it stays out of logs.
    const res = await fetch(url, { headers: { "X-Api-Key": key }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) {
      console.error("USDA search failed", res.status);
      return Response.json({ foods: [] });
    }
    const data = (await res.json()) as { foods?: UsdaFood[] };
    const seen = new Set<string>();
    const foods: FoodSuggestion[] = [];
    for (const f of data.foods ?? []) {
      const per100 = toPer100(f);
      const name = tidy(f.description);
      if (!per100 || seen.has(name)) continue;
      seen.add(name);
      foods.push({ name, source: "usda", detail: "USDA · per 100 g", per100 });
    }
    return Response.json({ foods: foods.slice(0, 6) });
  } catch (err) {
    console.error("USDA search error", err instanceof Error ? err.message : err);
    return Response.json({ foods: [] });
  }
}
