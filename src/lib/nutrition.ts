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
export const MICRO_KEYS = ["iron_mg", "calcium_mg", "folate_ug", "b12_ug"] as const;
export type MicroKey = (typeof MICRO_KEYS)[number];
export type MicrosPerGram = Record<MicroKey, number | null>;

// One editable row on the review screen.
export type DraftItem = Omit<DetectedItem, "box"> & { box: [number, number, number, number] | null } & {
  key: string;
  source: ItemSource;
  // Nutrients per gram at the time of detection/entry, so a grams change
  // rescales every nutrient proportionally.
  perGram: Record<NutrientKey, number>;
  iron_mg?: number | null;
  calcium_mg?: number | null;
  folate_ug?: number | null;
  b12_ug?: number | null;
  microsPerGram?: MicrosPerGram | null;
  // Fixed reference portion (as detected, picked, or added). The slider range
  // and the ½x/1x/2x buttons use it, never the live grams, so they can't feed
  // back into themselves.
  baseGrams: number;
  // Grams per piece for countable foods (bread, eggs...). When set, the
  // portion is edited as a piece count; grams = pieces x pieceGrams.
  pieceGrams: number | null;
  // Set once a nutrient is typed in by hand: the automatic AI check then leaves the numbers alone.
  handNumbers?: boolean;
};

export const MAX_GRAMS = 5000;

export const UNITS = { katori: 150, ladle: 60, cup: 200, tbsp: 15, tsp: 5 } as const;

// Typical weight of one piece of common countable foods, in grams.
const PIECE_GRAMS: [RegExp, number][] = [
  [/\b(?:p(a|o)rott?a|parotta|lachha)s?\b/i, 90],
  [/\b(?:chapp?at(h)?i|roti|phulka)s?\b/i, 40],
  [/\b(?:naan)s?\b/i, 90],
  [/\b(?:paratha)s?\b/i, 80],
  [/\b(?:puri|poori)s?\b/i, 25],
  [/\b(?:dosa)s?\b/i, 80],
  [/\b(?:idli|idly)s?\b/i, 40],
  [/\b(?:appam|palappam|vellayappam)s?\b/i, 50],
  // Kerala foods counted by the piece.
  [/\b(?:idiyappam|noolappam|string hopper)s?\b/i, 35],
  [/\b(?:puttu)s?\b/i, 120], // one cylinder
  [/\b(?:pathiri)s?\b/i, 30],
  [/\b(?:unniyappam|unni appam)s?\b/i, 25],
  [/\b(?:neyyappam)s?\b/i, 40],
  [/\b(?:pazham ?pori|ethakka appam|banana fritter)s?\b/i, 70],
  [/\b(?:ela ?ada|elayada)s?\b/i, 80],
  [/\b(?:kozhukatta)s?\b/i, 40],
  [/\b(?:sukhiyan|sugiyan)s?\b/i, 50],
  [/\b(?:cutlet)s?\b/i, 60],
  [/\b(?:egg puff|puffs?)\b/i, 90],
  [/\b(?:uttapam|uthappam)s?\b/i, 120],
  [/\b(?:achappam|murukku)s?\b/i, 10],
  [/\b(?:vada|vadai)s?\b/i, 50],
  [/\b(?:samosa)s?\b/i, 60],
  [/\b(?:tortilla)s?\b/i, 45],
  [/\b(?:bread slice|slice of bread|toast)s?\b/i, 30],
  [/\b(?:bagel)s?\b/i, 100],
  [/\b(?:egg)s?\b/i, 50],
  [/\b(?:banana)s?\b/i, 120],
  [/\b(?:apple)s?\b/i, 180],
  [/\b(?:orange)s?\b/i, 140],
  [/\b(?:cookie|biscuit)s?\b/i, 15],
];

export function defaultPieceGrams(name: string): number | null {
  for (const [pattern, grams] of PIECE_GRAMS) if (pattern.test(name)) return grams;
  return null;
}

const finite = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback);

// A blank hand-entered item: 100 g, no nutrients yet.
export function emptyItem(): DraftItem {
  return toDraft(
    {
      box: null,
      name: "",
      grams: 100,
      kcal: 0,
      protein_g: 0,
      carbs_g: 0,
      fat_g: 0,
      fiber_g: 0,
      sugar_g: 0,
      sodium_mg: 0,
      confidence: 1,
    },
    "manual",
  );
}

export function toDraft(
  item: (DetectedItem | (Omit<DetectedItem, "box"> & { box?: null })) &
    Partial<Record<MicroKey, number | null>>,
  source: ItemSource,
): DraftItem {
  const g = item.grams > 0 ? item.grams : 1;
  const perGram = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, item[k] / g])) as Record<
    NutrientKey,
    number
  >;
  const box = item.box?.length === 4 ? (item.box as [number, number, number, number]) : null;
  return {
    ...item,
    box,
    key: crypto.randomUUID(),
    source,
    perGram,
    microsPerGram: Object.fromEntries(
      MICRO_KEYS.map((k) => [k, item[k] == null ? null : item[k] / g]),
    ) as MicrosPerGram,
    baseGrams: item.grams > 0 ? item.grams : 100,
    pieceGrams: defaultPieceGrams(item.name),
  };
}

export function rescale(item: DraftItem, grams: number): DraftItem {
  grams = Math.min(MAX_GRAMS, Math.max(0, round1(finite(grams, item.grams))));
  const next = { ...item, grams };
  for (const k of NUTRIENT_KEYS) next[k] = round1(item.perGram[k] * grams);
  if (item.microsPerGram) {
    for (const k of MICRO_KEYS)
      next[k] = item.microsPerGram[k] == null ? null : round1(item.microsPerGram[k]! * grams);
  }
  return next;
}

// Manual override of one nutrient keeps grams fixed and updates the ratio.
export function setNutrient(item: DraftItem, k: NutrientKey, value: number): DraftItem {
  const g = item.grams > 0 ? item.grams : 1;
  value = Math.max(0, finite(value, 0));
  return { ...item, [k]: value, perGram: { ...item.perGram, [k]: value / g } };
}

export function totals(items: Pick<DetectedItem, NutrientKey>[]) {
  const t = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0])) as Record<NutrientKey, number>;
  for (const it of items) for (const k of NUTRIENT_KEYS) t[k] += Number(it[k]) || 0;
  return t;
}

export const round1 = (n: number) => Math.round(n * 10) / 10;
