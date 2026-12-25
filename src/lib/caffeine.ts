import { refreshWidget } from "@/lib/data";
import { supabase } from "@/lib/supabase";

// Caffeine estimates. Amounts vary with beans, leaves, grind and brewing time, so
// every number here is an estimate. Sources: Mayo Clinic's caffeine chart (coffee,
// espresso, instant coffee, tea, cola), Red Bull's label (energy drink), and for a
// French press about 11 mg of caffeine per gram of ground arabica, at about 5 g per
// level tablespoon (arabica is about 1.2% caffeine, and a press extracts most of it).
export const CAFFEINE_LIMIT_MG = 400; // US FDA: up to 400 mg a day for most healthy adults
export const LIMIT_SOURCE = "Up to 400 mg a day is the amount the US FDA gives for most healthy adults.";
export const MG_PER_TBSP_GROUND = 55;

export type CaffeinePreset = {
  id: string;
  name: string;
  serving: string; // what one serving is
  mg: number; // per serving
  kind: "coffee" | "tea" | "other";
};
export const PRESETS: CaffeinePreset[] = [
  { id: "filter", name: "Filter coffee", serving: "1 cup, 240 ml", mg: 96, kind: "coffee" },
  { id: "espresso", name: "Espresso", serving: "1 shot, 30 ml", mg: 64, kind: "coffee" },
  { id: "instant", name: "Instant coffee", serving: "1 tsp in a cup", mg: 62, kind: "coffee" },
  { id: "black-tea", name: "Black tea", serving: "1 cup, 240 ml", mg: 47, kind: "tea" },
  { id: "milk-tea", name: "Milk tea (chai)", serving: "1 cup, 150 ml", mg: 35, kind: "tea" },
  { id: "green-tea", name: "Green tea", serving: "1 cup, 240 ml", mg: 28, kind: "tea" },
  { id: "cola", name: "Cola", serving: "1 can, 330 ml", mg: 31, kind: "other" },
  { id: "energy", name: "Energy drink", serving: "1 can, 250 ml", mg: 80, kind: "other" },
];

// A French press: caffeine from the ground coffee used, shared across the cups it made.
export const frenchPressMg = (tbsp: number, cupsMade: number, cupsDrunk: number) =>
  Math.round((tbsp * MG_PER_TBSP_GROUND * cupsDrunk) / Math.max(1, cupsMade));

export type CaffeineEntry = { id: string; drink: string; mg: number; taken_at: string };

export async function getCaffeine(start: Date, end: Date): Promise<CaffeineEntry[]> {
  const { data, error } = await supabase
    .from("caffeine_logs")
    .select("id,drink,mg,taken_at")
    .gte("taken_at", start.toISOString())
    .lt("taken_at", end.toISOString())
    .order("taken_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as CaffeineEntry[];
}

export async function addCaffeine(drink: string, mg: number, takenAt?: Date): Promise<CaffeineEntry> {
  const amount = Math.round(mg);
  if (!(amount >= 1 && amount <= 1000)) throw new Error("Pick an amount between 1 and 1,000 mg.");
  const { data, error } = await supabase
    .from("caffeine_logs")
    .insert({
      drink: drink.trim().slice(0, 60) || "Caffeine",
      mg: amount,
      taken_at: (takenAt ?? new Date()).toISOString(),
    })
    .select("id,drink,mg,taken_at")
    .single();
  if (error) throw error;
  refreshWidget(); // the home screen widget shows today's caffeine
  return data as CaffeineEntry;
}

export async function deleteCaffeine(id: string) {
  const { error } = await supabase.from("caffeine_logs").delete().eq("id", id);
  if (error) throw error;
  refreshWidget();
}

// The most recent drink, to offer it again in one tap.
export async function lastCaffeine(): Promise<CaffeineEntry | null> {
  const { data, error } = await supabase
    .from("caffeine_logs")
    .select("id,drink,mg,taken_at")
    .order("taken_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as CaffeineEntry | null) ?? null;
}

// Missing table: the caffeine migration has not been run yet.
export const caffeineNeedsSetup = (e: unknown) =>
  typeof e === "object" &&
  e !== null &&
  ["42P01", "PGRST205"].includes(String((e as { code?: string }).code));
