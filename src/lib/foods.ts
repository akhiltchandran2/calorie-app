import { z } from "zod";
import { NUTRIENT_KEYS, defaultPieceGrams, rescale, type DraftItem, type NutrientKey } from "@/lib/nutrition";

// Nutrition for 100 g of a food, in the same units as meal_items.
export const Per100Schema = z.object({
  kcal: z.number(),
  protein_g: z.number(),
  carbs_g: z.number(),
  fat_g: z.number(),
  fiber_g: z.number(),
  sugar_g: z.number(),
  sodium_mg: z.number(),
});
export type Per100 = z.infer<typeof Per100Schema>;

// One row in the food name suggestions.
export type FoodSuggestion = {
  name: string;
  source: "history" | "usda" | "ai" | "barcode";
  detail?: string; // e.g. "USDA" or "Logged before"
  per100: Per100;
  typicalGrams?: number; // last portion logged, for history items
  pieceGrams?: number | null; // grams per piece when the food is countable
};

// Fill an item's name and nutrients from a suggestion, keeping its grams
// (or using the last logged portion for a fresh 100 g placeholder).
export function applyFood(item: DraftItem, food: FoodSuggestion): DraftItem {
  const perGram = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, food.per100[k] / 100])) as Record<
    NutrientKey,
    number
  >;
  const pieceGrams = food.pieceGrams || defaultPieceGrams(food.name);
  // A fresh placeholder takes the food's own portion: last logged, or one piece.
  const fresh = item.kcal === 0;
  const grams = fresh ? (food.typicalGrams ?? pieceGrams ?? item.grams) : item.grams;
  return rescale(
    { ...item, name: food.name, perGram, pieceGrams, baseGrams: grams > 0 ? grams : 100 },
    grams,
  );
}
