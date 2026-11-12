import { z } from "zod";
import { NUTRIENT_KEYS, rescale, type DraftItem, type NutrientKey } from "@/lib/nutrition";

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
  source: "history" | "usda" | "ai";
  detail?: string; // e.g. "USDA" or "Logged before"
  per100: Per100;
  typicalGrams?: number; // last portion logged, for history items
};

// Fill an item's name and nutrients from a suggestion, keeping its grams
// (or using the last logged portion for a fresh 100 g placeholder).
export function applyFood(item: DraftItem, food: FoodSuggestion): DraftItem {
  const perGram = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, food.per100[k] / 100])) as Record<
    NutrientKey,
    number
  >;
  const grams = food.typicalGrams && item.kcal === 0 ? food.typicalGrams : item.grams;
  return rescale({ ...item, name: food.name, perGram }, grams);
}
