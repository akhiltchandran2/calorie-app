import { requireUser } from "@/lib/server";
import type { FoodSuggestion } from "@/lib/foods";

type ProductResponse = {
  status?: number;
  product?: {
    product_name?: string;
    brands?: string;
    serving_quantity?: number;
    nutriments?: Record<string, number | undefined>;
  };
};

export async function GET(req: Request) {
  const denied = await requireUser(req);
  if (denied) return denied;
  const code = new URL(req.url).searchParams.get("code") ?? "";
  if (!/^\d{8,14}$/.test(code)) return Response.json({ error: "Enter a valid barcode" }, { status: 400 });

  let response: Response;
  try {
    response = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,nutriments,serving_quantity`,
      { headers: { "User-Agent": "SnapAndTrack/1.0" }, signal: AbortSignal.timeout(10_000) },
    );
  } catch {
    return Response.json({ error: "Could not reach Open Food Facts" }, { status: 502 });
  }
  if (!response.ok) return Response.json({ error: "Product not found" }, { status: 404 });
  const result = (await response.json()) as ProductResponse;
  const product = result.product;
  if (result.status !== 1 || !product?.product_name)
    return Response.json({ error: "Product not found" }, { status: 404 });
  const n = product.nutriments ?? {};
  const value = (...keys: string[]) => {
    for (const key of keys) if (n[key] != null && Number.isFinite(Number(n[key]))) return Number(n[key]);
    return null;
  };
  const serving = Number(product.serving_quantity);
  const food: FoodSuggestion = {
    name: product.product_name,
    source: "barcode",
    detail: product.brands ? `${product.brands} · Open Food Facts` : "Open Food Facts",
    typicalGrams: Number.isFinite(serving) && serving >= 1 && serving <= 2000 ? serving : undefined,
    per100: {
      kcal: Number(n["energy-kcal_100g"] ?? 0),
      protein_g: Number(n.proteins_100g ?? 0),
      carbs_g: Number(n.carbohydrates_100g ?? 0),
      fat_g: Number(n.fat_100g ?? 0),
      fiber_g: Number(n.fiber_100g ?? 0),
      sugar_g: Number(n.sugars_100g ?? 0),
      sodium_mg: Number(n.sodium_100g ?? 0) * 1000,
      iron_mg: value("iron_100g") == null ? null : value("iron_100g")! * 1000,
      calcium_mg: value("calcium_100g") == null ? null : value("calcium_100g")! * 1000,
      folate_ug:
        value("folates_100g", "vitamin-b9_100g") == null
          ? null
          : value("folates_100g", "vitamin-b9_100g")! * 1_000_000,
      b12_ug: value("vitamin-b12_100g") == null ? null : value("vitamin-b12_100g")! * 1_000_000,
    },
  };
  return Response.json(food);
}
