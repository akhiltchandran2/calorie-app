import { z } from "zod";
import { Per100Schema, type FoodSuggestion } from "@/lib/foods";
import { geminiJson, requireUser } from "@/lib/server";

// AI nutrition estimate for a typed food name, per 100 g. Used for dishes a
// database won't match, e.g. "chia seeds with oats" or "masala dosa".
const SYSTEM = `You are a nutrition analyst. Given a food or dish name, return typical nutrition per 100 g as eaten (cooked where that is usual), using standard food-composition values (USDA-style). For mixed dishes assume a typical home recipe.
piece_grams: if this food is usually counted in pieces (for example porotta, chapati, dosa, idli, egg, banana), the weight in grams of one typical piece; otherwise 0. Return only the numbers.`;

const EstimateSchema = Per100Schema.extend({
  piece_grams: z.number().describe("Grams per typical piece, or 0 if not counted in pieces"),
});

export async function POST(req: Request) {
  const denied = await requireUser(req);
  if (denied) return denied;

  let name = "";
  try {
    const body = (await req.json()) as { name?: unknown };
    name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (name.length < 2) return Response.json({ error: "Type a food name first" }, { status: 400 });

  const result = await geminiJson([{ text: `Food: ${name}` }], SYSTEM, EstimateSchema, 15_000, req);
  if ("response" in result) return result.response;

  const p = result.data;
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
  const food: FoodSuggestion = {
    name,
    source: "ai",
    detail: "AI estimate · per 100 g",
    pieceGrams: p.piece_grams >= 5 && p.piece_grams <= 1000 ? Math.round(p.piece_grams) : null,
    per100: {
      kcal: clamp(p.kcal, 900),
      protein_g: clamp(p.protein_g, 100),
      carbs_g: clamp(p.carbs_g, 100),
      fat_g: clamp(p.fat_g, 100),
      fiber_g: clamp(p.fiber_g, 100),
      sugar_g: clamp(p.sugar_g, 100),
      sodium_mg: clamp(p.sodium_mg, 40_000),
    },
  };
  return Response.json({ food });
}
