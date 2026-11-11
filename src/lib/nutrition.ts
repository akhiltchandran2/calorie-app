import { z } from "zod";

// What the vision model returns for each food it sees.
export const DetectedItemSchema = z.object({
  // A plain fixed-length array: z.tuple emits JSON Schema prefixItems, which
  // Gemini's responseJsonSchema may not support.
  box: z
    .array(z.number().int())
    .length(4)
    .describe("Food bounding box [ymin, xmin, ymax, xmax], normalized from 0 to 1000"),
  name: z.string().describe("Short food name, e.g. 'Basmati rice, cooked'"),
  grams: z.number().describe("Estimated edible weight in grams"),
  kcal: z.number(),
  protein_g: z.number(),
  carbs_g: z.number(),
  fat_g: z.number(),
  fiber_g: z.number(),
  sugar_g: z.number(),
  sodium_mg: z.number(),
  confidence: z.number().describe("0 to 1: how sure you are about identity AND portion"),
});

export const AnalysisSchema = z.object({
  is_food: z.boolean().describe("false if the photo shows no food"),
  meal_title: z.string().describe("Fun 2-5 word title for the meal"),
  items: z.array(DetectedItemSchema),
});

export type DetectedItem = z.infer<typeof DetectedItemSchema>;
export type Analysis = z.infer<typeof AnalysisSchema>;
export type ItemSource = "photo" | "barcode" | "manual";

export const NUTRIENT_KEYS = [
  "kcal",
  "protein_g",
  "carbs_g",
  "fat_g",
  "fiber_g",
  "sugar_g",
  "sodium_mg",
] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];

// One editable row on the review screen.
export type DraftItem = Omit<DetectedItem, "box"> & { box: [number, number, number, number] | null } & {
  key: string;
  source: ItemSource;
  // Nutrients per gram at the time of detection/entry, so a grams change
  // rescales every nutrient proportionally.
  perGram: Record<NutrientKey, number>;
};

export function toDraft(
  item: DetectedItem | (Omit<DetectedItem, "box"> & { box?: null }),
  source: ItemSource,
): DraftItem {
  const g = item.grams > 0 ? item.grams : 1;
  const perGram = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, item[k] / g])) as Record<
    NutrientKey,
    number
  >;
  const box = item.box?.length === 4 ? (item.box as [number, number, number, number]) : null;
  return { ...item, box, key: crypto.randomUUID(), source, perGram };
}

export function rescale(item: DraftItem, grams: number): DraftItem {
  const next = { ...item, grams };
  for (const k of NUTRIENT_KEYS) next[k] = round1(item.perGram[k] * grams);
  return next;
}

// Manual override of one nutrient keeps grams fixed and updates the ratio.
export function setNutrient(item: DraftItem, k: NutrientKey, value: number): DraftItem {
  const g = item.grams > 0 ? item.grams : 1;
  return { ...item, [k]: value, perGram: { ...item.perGram, [k]: value / g } };
}

export function totals(items: Pick<DetectedItem, NutrientKey>[]) {
  const t = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0])) as Record<NutrientKey, number>;
  for (const it of items) for (const k of NUTRIENT_KEYS) t[k] += Number(it[k]) || 0;
  return t;
}

export const round1 = (n: number) => Math.round(n * 10) / 10;
