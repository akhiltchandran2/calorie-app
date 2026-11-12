import { supabase } from "@/lib/supabase";
import type { FoodSuggestion } from "@/lib/foods";

export type Goals = { goal_kcal: number; goal_protein_g: number; goal_carbs_g: number; goal_fat_g: number };
export type MealItem = {
  id: string;
  name: string;
  grams: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
};
export type Meal = {
  id: string;
  eaten_at: string;
  meal_type: "breakfast" | "lunch" | "dinner" | "snack";
  photo_path: string | null;
  photo_url: string | null;
  note: string | null;
  meal_items: MealItem[];
};
export type DayKcal = { date: string; kcal: number };
export const DEFAULT_GOALS: Goals = {
  goal_kcal: 2000,
  goal_protein_g: 120,
  goal_carbs_g: 220,
  goal_fat_g: 65,
};

export async function getGoals(): Promise<Goals> {
  const { data, error } = await supabase
    .from("profiles")
    .select("goal_kcal,goal_protein_g,goal_carbs_g,goal_fat_g")
    .maybeSingle();
  if (error) throw error;
  return data ?? DEFAULT_GOALS;
}
export async function updateGoals(goals: Goals) {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) throw new Error("Sign in to save your goals.");
  const { error } = await supabase.from("profiles").upsert({ id: user.id, ...goals });
  if (error) throw error;
}
export async function getMeals(start: Date, end: Date): Promise<Meal[]> {
  const { data, error } = await supabase
    .from("meals")
    .select(
      "id,eaten_at,meal_type,photo_path,note,meal_items(id,name,grams,kcal,protein_g,carbs_g,fat_g,fiber_g,sugar_g,sodium_mg)",
    )
    .gte("eaten_at", start.toISOString())
    .lt("eaten_at", end.toISOString())
    .order("eaten_at", { ascending: false });
  if (error) throw error;
  const meals = (data ?? []) as unknown as Meal[];
  const paths = meals.flatMap((m) => (m.photo_path ? [m.photo_path] : []));
  if (paths.length) {
    const { data: signed, error: photoError } = await supabase.storage
      .from("meal-photos")
      .createSignedUrls(paths, 3600);
    if (photoError) throw photoError;
    const urls = new Map(paths.map((path, i) => [path, signed?.[i]?.signedUrl ?? null]));
    for (const meal of meals) meal.photo_url = meal.photo_path ? (urls.get(meal.photo_path) ?? null) : null;
  } else for (const meal of meals) meal.photo_url = null;
  return meals;
}
export async function deleteMeal(meal: Meal) {
  const { error } = await supabase.from("meals").delete().eq("id", meal.id);
  if (error) throw error;
  if (meal.photo_path) {
    const { error: photoError } = await supabase.storage.from("meal-photos").remove([meal.photo_path]);
    if (photoError) throw photoError;
  }
}
// Copy a meal and its items to now. The photo is not shared: deleting either
// meal removes its photo file, which would break the other one.
export async function logAgain(meal: Meal) {
  const { data: copy, error } = await supabase
    .from("meals")
    .insert({ meal_type: meal.meal_type, note: meal.note })
    .select("id")
    .single();
  if (error) throw error;
  const { error: itemsError } = await supabase.from("meal_items").insert(
    meal.meal_items.map((item) => ({
      meal_id: copy.id,
      source: "manual",
      name: item.name,
      grams: item.grams,
      kcal: item.kcal,
      protein_g: item.protein_g,
      carbs_g: item.carbs_g,
      fat_g: item.fat_g,
      fiber_g: item.fiber_g,
      sugar_g: item.sugar_g,
      sodium_mg: item.sodium_mg,
    })),
  );
  if (itemsError) {
    await supabase.from("meals").delete().eq("id", copy.id); // no half-saved copies
    throw itemsError;
  }
  return meal.meal_items.reduce((n, item) => n + Number(item.kcal || 0), 0);
}
export async function getStreak(today = new Date()): Promise<number> {
  const start = new Date(today);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - 366);
  const { data, error } = await supabase
    .from("meals")
    .select("eaten_at")
    .gte("eaten_at", start.toISOString())
    .lt("eaten_at", new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).toISOString())
    .order("eaten_at", { ascending: false });
  if (error) throw error;
  const days = new Set((data ?? []).map((m) => new Date(m.eaten_at).toLocaleDateString("en-CA")));
  const cursor = new Date(today);
  cursor.setHours(0, 0, 0, 0);
  if (!days.has(cursor.toLocaleDateString("en-CA"))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(cursor.toLocaleDateString("en-CA"))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
export async function getWeekKcal(start: Date, end: Date): Promise<DayKcal[]> {
  const { data, error } = await supabase
    .from("meals")
    .select("eaten_at,meal_items(kcal)")
    .gte("eaten_at", start.toISOString())
    .lt("eaten_at", end.toISOString());
  if (error) throw error;
  const sums = new Map<string, number>();
  for (const meal of (data ?? []) as unknown as { eaten_at: string; meal_items: { kcal: number }[] }[]) {
    const key = new Date(meal.eaten_at).toLocaleDateString("en-CA");
    sums.set(key, (sums.get(key) ?? 0) + meal.meal_items.reduce((n, item) => n + Number(item.kcal || 0), 0));
  }
  const result: DayKcal[] = [];
  for (let day = new Date(start); day < end; day.setDate(day.getDate() + 1)) {
    const date = day.toLocaleDateString("en-CA");
    result.push({ date, kcal: sums.get(date) ?? 0 });
  }
  return result;
}

// Foods you logged before whose name contains `query`, newest first, one per
// name, with nutrition converted to per 100 g from the saved portion.
export async function searchFoodHistory(query: string): Promise<FoodSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`; // match literally
  const { data, error } = await supabase
    .from("meal_items")
    .select("name,grams,kcal,protein_g,carbs_g,fat_g,fiber_g,sugar_g,sodium_mg")
    .ilike("name", pattern)
    .gt("grams", 0)
    .order("created_at", { ascending: false })
    .limit(40);
  if (error) throw error;
  const seen = new Set<string>();
  const foods: FoodSuggestion[] = [];
  for (const row of data ?? []) {
    const key = row.name.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const f = 100 / Number(row.grams);
    foods.push({
      name: row.name,
      source: "history",
      detail: `Logged before · ${Math.round(Number(row.grams))} g`,
      typicalGrams: Number(row.grams),
      per100: {
        kcal: Number(row.kcal) * f,
        protein_g: Number(row.protein_g) * f,
        carbs_g: Number(row.carbs_g) * f,
        fat_g: Number(row.fat_g) * f,
        fiber_g: Number(row.fiber_g) * f,
        sugar_g: Number(row.sugar_g) * f,
        sodium_mg: Number(row.sodium_mg) * f,
      },
    });
    if (foods.length === 4) break;
  }
  return foods;
}
