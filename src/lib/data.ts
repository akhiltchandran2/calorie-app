import { supabase } from "@/lib/supabase";
import type { FoodSuggestion } from "@/lib/foods";
import type { ItemSource } from "@/lib/nutrition";
import { sha256Hex } from "@/lib/health";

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
  iron_mg?: number | null;
  calcium_mg?: number | null;
  folate_ug?: number | null;
  b12_ug?: number | null;
};
export type Meal = {
  id: string;
  eaten_at: string;
  meal_type: "breakfast" | "lunch" | "dinner" | "snack";
  photo_path: string | null;
  photo_url: string | null;
  title: string | null; // AI or user title, e.g. "Kerala lunch plate"
  note: string | null; // the user's own note
  meal_items: MealItem[];
};
// One item as saved: nutrition for the logged portion.
export type ItemInput = Omit<MealItem, "id"> & { confidence: number | null; source: ItemSource };
export type MealInput = {
  meal_type: Meal["meal_type"];
  eaten_at?: string; // ISO; defaults to now on create, unchanged on edit
  photo_path?: string | null; // create only
  // Create only: a random id made once per meal being logged. Saving again with the
  // same id (a retry after a dropped connection) returns the meal already saved.
  client_id?: string;
  title: string | null;
  note: string | null;
  items: ItemInput[];
};
export type SavedMeal = {
  id: string;
  name: string;
  meal_type: Meal["meal_type"];
  items: ItemInput[];
  created_at: string;
};
export type Weight = { measured_on: string; kg: number };
export type DayKcal = { date: string; kcal: number };
export const DEFAULT_GOALS: Goals = {
  goal_kcal: 2000,
  goal_protein_g: 120,
  goal_carbs_g: 220,
  goal_fat_g: 65,
};

// Refresh the public widget feed (/api/widget) after a change. Runs in the background:
// a failure never affects the save, and the next change tries again.
export function refreshWidget() {
  void supabase.auth
    .getSession()
    .then(({ data }) =>
      data.session
        ? fetch("/api/widget", {
            method: "POST",
            headers: { authorization: `Bearer ${data.session.access_token}` },
          })
        : undefined,
    )
    .catch(() => {});
}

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
  refreshWidget();
}
// True when a query failed because a table or column from a migration the
// user has not run yet is missing.
export const isMissingSchema = (e: unknown) =>
  ["42P01", "42703", "PGRST204", "PGRST205"].includes(String((e as { code?: string } | null)?.code));

// Micronutrient columns come from migration 005. Until it has been run, read
// meal items without them instead of failing (42703: undefined column).
const MICROS = ",iron_mg,calcium_mg,folate_ug,b12_ug";
let hasMicros = true;
async function withMicros<R extends { error: { code?: string } | null }>(
  run: (micros: string) => PromiseLike<R>,
): Promise<R> {
  if (hasMicros) {
    const result = await run(MICROS);
    if (result.error?.code !== "42703") return result;
    hasMicros = false;
  }
  return run("");
}
export async function getMeals(start: Date, end: Date): Promise<Meal[]> {
  const { data, error } = await withMicros((micros) =>
    supabase
      .from("meals")
      .select(
        `id,eaten_at,meal_type,photo_path,title,note,meal_items(id,name,grams,kcal,protein_g,carbs_g,fat_g,fiber_g,sugar_g,sodium_mg${micros})`,
      )
      .gte("eaten_at", start.toISOString())
      .lt("eaten_at", end.toISOString())
      .order("eaten_at", { ascending: false }),
  );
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
  // Photo first: if that fails the meal stays, so the delete can be retried.
  if (meal.photo_path) {
    const { error: photoError } = await supabase.storage.from("meal-photos").remove([meal.photo_path]);
    if (photoError) throw photoError;
  }
  const { error } = await supabase.from("meals").delete().eq("id", meal.id);
  if (error) throw error;
  refreshWidget();
}

const round1 = (n: number) => Math.round(Number(n || 0) * 10) / 10;
const cleanItem = (i: ItemInput): ItemInput => ({
  name: i.name.trim().slice(0, 200),
  grams: round1(i.grams),
  kcal: round1(i.kcal),
  protein_g: round1(i.protein_g),
  carbs_g: round1(i.carbs_g),
  fat_g: round1(i.fat_g),
  fiber_g: round1(i.fiber_g),
  sugar_g: round1(i.sugar_g),
  sodium_mg: round1(i.sodium_mg),
  iron_mg: i.iron_mg == null ? null : round1(i.iron_mg),
  calcium_mg: i.calcium_mg == null ? null : round1(i.calcium_mg),
  folate_ug: i.folate_ug == null ? null : round1(i.folate_ug),
  b12_ug: i.b12_ug == null ? null : round1(i.b12_ug),
  confidence: i.confidence == null ? null : Math.min(1, Math.max(0, Math.round(i.confidence * 100) / 100)),
  source: i.source,
});

// Create (id null) or replace a meal and all its items in one transaction
// (the save_meal database function). Returns the meal id.
export async function saveMeal(id: string | null, meal: MealInput): Promise<string> {
  const items = meal.items.filter((i) => i.name.trim()).map(cleanItem);
  if (!items.length) throw new Error("Add at least one named item.");
  const { data, error } = await supabase.rpc("save_meal", {
    p_meal_id: id,
    p_meal: {
      meal_type: meal.meal_type,
      eaten_at: meal.eaten_at ?? null,
      photo_path: meal.photo_path ?? null,
      title: meal.title?.trim() || null,
      note: meal.note?.trim() || null,
      client_id: id ? null : (meal.client_id ?? null),
    },
    p_items: items,
  });
  if (error) throw error;
  refreshWidget();
  return data as string;
}

// Upload a meal photo, then save the meal. If the save fails, the uploaded
// photo is removed so no orphan file is left behind.
export async function saveMealWithPhoto(photo: Blob | null, meal: MealInput): Promise<string> {
  // A retry of a save that may have gone through: don't upload the photo again.
  if (meal.client_id && triedSaves.has(meal.client_id)) {
    const done = await savedMealId(meal.client_id);
    if (done) return done;
  }
  if (meal.client_id) triedSaves.add(meal.client_id);
  let photo_path: string | null = null;
  if (photo) {
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth.user?.id;
    if (!uid) throw new Error("Session expired. Sign in again.");
    photo_path = `${uid}/${crypto.randomUUID()}.jpg`;
    const up = await supabase.storage
      .from("meal-photos")
      .upload(photo_path, photo, { contentType: "image/jpeg" });
    if (up.error) throw up.error;
  }
  try {
    return await saveMeal(null, { ...meal, photo_path });
  } catch (e) {
    // Only remove the photo once it's clear the meal wasn't saved. A dropped
    // connection can lose the reply to a save that did go through.
    if (
      photo_path &&
      (!meal.client_id || (await savedMealId(meal.client_id).catch(() => "unknown")) === null)
    )
      await supabase.storage.from("meal-photos").remove([photo_path]);
    throw e;
  }
}

// client_ids already sent once in this visit, so only a retry checks first.
const triedSaves = new Set<string>();

// The meal saved with this client_id, or null if there is none.
async function savedMealId(clientId: string): Promise<string | null> {
  const { data, error } = await supabase.from("meals").select("id").eq("client_id", clientId).maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
}

const toInput = ({ id: _id, ...item }: MealItem): ItemInput => ({
  ...item,
  confidence: null,
  source: "manual",
});

// Change a logged meal in place: scale every item's portion (and nutrition)
// by `scale`, and/or move it to another meal type or time. Photo, title and
// note stay as they are.
export async function adjustMeal(
  meal: Meal,
  {
    scale = 1,
    mealType = meal.meal_type,
    eatenAt = meal.eaten_at,
  }: { scale?: number; mealType?: Meal["meal_type"]; eatenAt?: string },
) {
  const times = (n?: number | null) => (n == null ? null : Number(n) * scale);
  await saveMeal(meal.id, {
    meal_type: mealType,
    eaten_at: eatenAt,
    title: meal.title,
    note: meal.note,
    items: meal.meal_items.map((item) => {
      const input = toInput(item);
      return {
        ...input,
        grams: Number(item.grams) * scale,
        kcal: Number(item.kcal) * scale,
        protein_g: Number(item.protein_g) * scale,
        carbs_g: Number(item.carbs_g) * scale,
        fat_g: Number(item.fat_g) * scale,
        fiber_g: Number(item.fiber_g) * scale,
        sugar_g: Number(item.sugar_g) * scale,
        sodium_mg: Number(item.sodium_mg) * scale,
        iron_mg: times(input.iron_mg),
        calcium_mg: times(input.calcium_mg),
        folate_ug: times(input.folate_ug),
        b12_ug: times(input.b12_ug),
      };
    }),
  });
}

// Copy a meal and its items, to now or to eatenAt (ISO). The photo is not
// shared: deleting either meal removes its photo file, which would break the
// other one. Returns the copy's calories.
export async function logAgain(meal: Meal, eatenAt?: string) {
  await saveMeal(null, {
    meal_type: meal.meal_type,
    eaten_at: eatenAt,
    title: meal.title,
    note: null,
    items: meal.meal_items.map(toInput),
  });
  return meal.meal_items.reduce((n, item) => n + Number(item.kcal || 0), 0);
}

// Saved meals (favourites) -----------------------------------------------------
export async function getSavedMeals(): Promise<SavedMeal[]> {
  const { data, error } = await supabase
    .from("saved_meals")
    .select("id,name,meal_type,items,created_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as SavedMeal[];
}
export async function saveFavorite(meal: Meal, name?: string) {
  const { error } = await supabase.from("saved_meals").insert({
    name: (name || meal.title || meal.meal_items.map((i) => i.name).join(", ")).slice(0, 120),
    meal_type: meal.meal_type,
    items: meal.meal_items.map((item) => cleanItem(toInput(item))),
  });
  if (error) throw error;
}
export async function deleteSavedMeal(id: string) {
  const { error } = await supabase.from("saved_meals").delete().eq("id", id);
  if (error) throw error;
}
export async function logSavedMeal(saved: SavedMeal, mealType = saved.meal_type) {
  await saveMeal(null, { meal_type: mealType, title: saved.name, note: null, items: saved.items });
  return saved.items.reduce((n, item) => n + Number(item.kcal || 0), 0);
}

// Weights ---------------------------------------------------------------------
export async function getWeights(days = 180): Promise<Weight[]> {
  const since = new Date();
  since.setDate(since.getDate() - days);
  const { data, error } = await supabase
    .from("weights")
    .select("measured_on,kg")
    .gte("measured_on", since.toLocaleDateString("en-CA"))
    .order("measured_on", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((w) => ({ measured_on: w.measured_on, kg: Number(w.kg) }));
}
// One entry per day: saving again on the same day replaces it.
export async function saveWeight(kg: number, measuredOn = new Date().toLocaleDateString("en-CA")) {
  if (!(kg > 0 && kg < 500)) throw new Error("Enter a weight between 1 and 500 kg.");
  const { error } = await supabase
    .from("weights")
    .upsert(
      { measured_on: measuredOn, kg: Math.round(kg * 100) / 100 },
      { onConflict: "user_id,measured_on" },
    );
  if (error) throw error;
}
export async function deleteWeight(measuredOn: string) {
  const { error } = await supabase.from("weights").delete().eq("measured_on", measuredOn);
  if (error) throw error;
}

// Nutrition per local day over a range (for history, insights, export).
export type DayTotals = {
  date: string; // YYYY-MM-DD local
  meals: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
};
export async function getDayTotals(start: Date, end: Date): Promise<DayTotals[]> {
  const { data, error } = await supabase
    .from("meals")
    .select("eaten_at,meal_items(kcal,protein_g,carbs_g,fat_g,fiber_g,sugar_g,sodium_mg)")
    .gte("eaten_at", start.toISOString())
    .lt("eaten_at", end.toISOString());
  if (error) throw error;
  const days = new Map<string, DayTotals>();
  for (let d = new Date(start); d < end; d.setDate(d.getDate() + 1)) {
    const date = d.toLocaleDateString("en-CA");
    days.set(date, {
      date,
      meals: 0,
      kcal: 0,
      protein_g: 0,
      carbs_g: 0,
      fat_g: 0,
      fiber_g: 0,
      sugar_g: 0,
      sodium_mg: 0,
    });
  }
  type Row = { eaten_at: string; meal_items: Omit<MealItem, "id" | "name" | "grams">[] };
  for (const meal of (data ?? []) as unknown as Row[]) {
    const day = days.get(new Date(meal.eaten_at).toLocaleDateString("en-CA"));
    if (!day) continue;
    day.meals++;
    for (const item of meal.meal_items)
      for (const k of ["kcal", "protein_g", "carbs_g", "fat_g", "fiber_g", "sugar_g", "sodium_mg"] as const)
        day[k] += Number(item[k] || 0);
  }
  return [...days.values()];
}

// Every logged item, oldest first, for CSV export. Fetched in pages: the API
// returns at most 1000 rows per request.
export type ExportMeal = {
  eaten_at: string;
  meal_type: string;
  title: string | null;
  note: string | null;
  meal_items: (Omit<MealItem, "id"> & { source: string })[];
};
export async function getAllItemsForExport(): Promise<ExportMeal[]> {
  const PAGE = 500;
  const all: ExportMeal[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await withMicros((micros) =>
      supabase
        .from("meals")
        .select(
          `eaten_at,meal_type,title,note,meal_items(name,grams,kcal,protein_g,carbs_g,fat_g,fiber_g,sugar_g,sodium_mg${micros},source)`,
        )
        .order("eaten_at", { ascending: true })
        .order("id", { ascending: true }) // stable order across pages
        .range(from, from + PAGE - 1),
    );
    if (error) throw error;
    all.push(...((data ?? []) as unknown as ExportMeal[]));
    if (!data || data.length < PAGE) return all;
  }
}

// Per-day records other than meals, for the CSV export. Tables from later
// migrations may not exist yet; those come back empty.
export type ExportDay = {
  date: string;
  weight_kg?: number;
  water_ml?: number;
  active_kcal?: number | null;
  steps?: number | null;
  exercise_min?: number | null;
  workouts: string[];
};
export async function getDailyRecordsForExport(): Promise<ExportDay[]> {
  const PAGE = 500;
  const all = async (table: string, columns: string, order: string, optional: boolean) => {
    const rows: Record<string, unknown>[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from(table)
        .select(columns)
        .order(order, { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) {
        if (optional) return rows;
        throw error;
      }
      rows.push(...((data ?? []) as unknown as Record<string, unknown>[]));
      if (!data || data.length < PAGE) return rows;
    }
  };
  const [weights, water, activity, workouts] = await Promise.all([
    all("weights", "measured_on,kg", "measured_on", false),
    all("water", "logged_on,ml", "logged_on", true),
    all("activity_days", "day,active_kcal,steps,exercise_min", "day", true),
    all("workouts", "name,started_at,duration_min,kcal", "started_at", true),
  ]);
  const days = new Map<string, ExportDay>();
  const day = (date: string) => {
    let d = days.get(date);
    if (!d) days.set(date, (d = { date, workouts: [] }));
    return d;
  };
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  for (const w of weights) day(String(w.measured_on)).weight_kg = Number(w.kg);
  for (const w of water) day(String(w.logged_on)).water_ml = Number(w.ml);
  for (const a of activity)
    Object.assign(day(String(a.day)), {
      active_kcal: n(a.active_kcal),
      steps: n(a.steps),
      exercise_min: n(a.exercise_min),
    });
  for (const w of workouts) {
    const start = new Date(String(w.started_at));
    const parts = [String(w.name)];
    if (w.duration_min != null) parts.push(`${Math.round(Number(w.duration_min))} min`);
    if (w.kcal != null) parts.push(`${Math.round(Number(w.kcal))} kcal`);
    day(start.toLocaleDateString("en-CA")).workouts.push(parts.join(" "));
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// Reminder settings (profiles columns).
export type ReminderSettings = { reminders_enabled: boolean; reminder_times: string[]; time_zone: string };
export async function getReminderSettings(): Promise<ReminderSettings> {
  const { data, error } = await supabase
    .from("profiles")
    .select("reminders_enabled,reminder_times,time_zone")
    .maybeSingle();
  if (error) throw error;
  return data ?? { reminders_enabled: false, reminder_times: [], time_zone: "Asia/Kolkata" };
}
export async function updateReminderSettings(settings: ReminderSettings) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Sign in to save reminders.");
  const { error } = await supabase.from("profiles").upsert({ id: auth.user.id, ...settings });
  if (error) throw error;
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
const FOOD_FIELDS = "name,grams,kcal,protein_g,carbs_g,fat_g,fiber_g,sugar_g,sodium_mg";
type FoodRow = Record<"name", string> &
  Record<"grams" | "kcal" | "protein_g" | "carbs_g" | "fat_g" | "fiber_g" | "sugar_g" | "sodium_mg", number> &
  Partial<Record<"iron_mg" | "calcium_mg" | "folate_ug" | "b12_ug", number | null>>;

// A logged item as a suggestion, scaled to 100 g, keeping its portion.
function historySuggestion(row: FoodRow): FoodSuggestion {
  const f = 100 / Number(row.grams);
  const micro = (v: number | null | undefined) => (v == null ? null : Number(v) * f);
  return {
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
      iron_mg: micro(row.iron_mg),
      calcium_mg: micro(row.calcium_mg),
      folate_ug: micro(row.folate_ug),
      b12_ug: micro(row.b12_ug),
    },
  };
}

export async function searchFoodHistory(query: string): Promise<FoodSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`; // match literally
  const { data, error } = await withMicros((micros) =>
    supabase
      .from("meal_items")
      .select(`${FOOD_FIELDS}${micros}`)
      .ilike("name", pattern)
      .gt("grams", 0)
      .order("created_at", { ascending: false })
      .limit(40),
  );
  if (error) throw error;
  const seen = new Set<string>();
  const foods: FoodSuggestion[] = [];
  for (const row of (data ?? []) as unknown as FoodRow[]) {
    const key = row.name.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    foods.push(historySuggestion(row));
    if (foods.length === 4) break;
  }
  return foods;
}

// Logged foods whose name matches, newest first, with the day they were eaten.
export type FoodMatch = {
  name: string;
  kcal: number;
  grams: number;
  eaten_at: string;
  meal_type: Meal["meal_type"];
};
export async function searchLoggedFoods(query: string, limit = 30): Promise<FoodMatch[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`; // match literally
  const { data, error } = await supabase
    .from("meal_items")
    .select("name,kcal,grams,created_at,meals!inner(eaten_at,meal_type)")
    .ilike("name", pattern)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  type Row = {
    name: string;
    kcal: number;
    grams: number;
    meals:
      | { eaten_at: string; meal_type: Meal["meal_type"] }
      | { eaten_at: string; meal_type: Meal["meal_type"] }[];
  };
  return ((data ?? []) as unknown as Row[])
    .map((r) => {
      const meal = Array.isArray(r.meals) ? r.meals[0] : r.meals;
      return {
        name: r.name,
        kcal: Number(r.kcal) || 0,
        grams: Number(r.grams) || 0,
        eaten_at: meal?.eaten_at ?? "",
        meal_type: meal?.meal_type ?? "snack",
      };
    })
    .filter((m) => m.eaten_at)
    .sort((a, b) => b.eaten_at.localeCompare(a.eaten_at));
}

// The foods you log most often lately, each with its latest portion.
export async function getUsualFoods(limit = 8): Promise<FoodSuggestion[]> {
  const { data, error } = await withMicros((micros) =>
    supabase
      .from("meal_items")
      .select(`${FOOD_FIELDS}${micros}`)
      .gt("grams", 0)
      .order("created_at", { ascending: false })
      .limit(300),
  );
  if (error) throw error;
  const foods = new Map<string, { row: FoodRow; count: number }>();
  for (const row of (data ?? []) as unknown as FoodRow[]) {
    const key = row.name.trim().toLowerCase();
    if (!key) continue;
    const found = foods.get(key);
    if (found) found.count++;
    else foods.set(key, { row, count: 1 });
  }
  return [...foods.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
    .map(({ row }) => historySuggestion(row));
}

// Profile photo: one file per user at "<uid>/avatar.jpg" in the private
// photo bucket. The bucket allows insert and delete (not update), so a new
// photo replaces the old one by deleting it first.
const AVATAR = "avatar.jpg";
async function uid() {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Sign in to change your photo.");
  return data.user.id;
}
export async function getAvatarUrl(): Promise<string | null> {
  const id = await uid();
  const { data: files } = await supabase.storage.from("meal-photos").list(id, { search: AVATAR });
  const file = files?.find((f) => f.name === AVATAR);
  if (!file) return null;
  const { data } = await supabase.storage.from("meal-photos").createSignedUrl(`${id}/${AVATAR}`, 3600);
  // The update time busts the browser cache after a new upload.
  return data?.signedUrl ? `${data.signedUrl}&v=${encodeURIComponent(file.updated_at ?? "")}` : null;
}
export async function uploadAvatar(photo: Blob) {
  const path = `${await uid()}/${AVATAR}`;
  await supabase.storage.from("meal-photos").remove([path]);
  const { error } = await supabase.storage
    .from("meal-photos")
    .upload(path, photo, { contentType: "image/jpeg" });
  if (error) throw error;
}
export async function removeAvatar() {
  const { error } = await supabase.storage.from("meal-photos").remove([`${await uid()}/${AVATAR}`]);
  if (error) throw error;
}

// Water ----------------------------------------------------------------------
export const DEFAULT_WATER_GOAL = 2500;
export type WaterDay = { ml: number; goal: number };
// Water drunk on a local day (YYYY-MM-DD) and the daily goal, in ml.
export async function getWater(day: string): Promise<WaterDay> {
  const [water, profile] = await Promise.all([
    supabase.from("water").select("ml").eq("logged_on", day).maybeSingle(),
    supabase.from("profiles").select("goal_water_ml").maybeSingle(),
  ]);
  if (water.error) throw water.error;
  if (profile.error) throw profile.error;
  return { ml: water.data?.ml ?? 0, goal: profile.data?.goal_water_ml ?? DEFAULT_WATER_GOAL };
}
// Adds (or removes, if negative) water for a day. Returns the new total.
export async function addWater(day: string, ml: number): Promise<number> {
  const { data, error } = await supabase.rpc("add_water", { p_day: day, p_ml: Math.round(ml) });
  if (error) throw error;
  return Number(data);
}
export async function updateWaterGoal(ml: number) {
  if (!(ml >= 250 && ml <= 10000)) throw new Error("Pick a goal between 250 and 10,000 ml.");
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Sign in to save your water goal.");
  const { error } = await supabase
    .from("profiles")
    .upsert({ id: auth.user.id, goal_water_ml: Math.round(ml) });
  if (error) throw error;
}

// Apple Health (synced by an iOS Shortcut) ----------------------------------
export type ActivityDay = {
  active_kcal: number | null;
  steps: number | null;
  exercise_min: number | null;
  // Minutes asleep the night before this day, from Apple Health.
  sleep_min: number | null;
  synced_at: string;
};
export type Workout = {
  id: string;
  name: string;
  started_at: string;
  duration_min: number | null;
  kcal: number | null;
  distance_km: number | null;
};
// Activity totals and workouts for one local day. start/end bound the day.
export async function getActivity(
  day: string,
  start: Date,
  end: Date,
): Promise<{ activity: ActivityDay | null; workouts: Workout[] }> {
  // Sleep needs the 008_sleep database update; until it's in, read the day without it.
  const readDay = async () => {
    const withSleep = await supabase
      .from("activity_days")
      .select("active_kcal,steps,exercise_min,sleep_min,synced_at")
      .eq("day", day)
      .maybeSingle();
    if (withSleep.error?.code !== "42703") return withSleep;
    return supabase
      .from("activity_days")
      .select("active_kcal,steps,exercise_min,synced_at")
      .eq("day", day)
      .maybeSingle();
  };
  const [activity, workouts] = await Promise.all([
    readDay(),
    supabase
      .from("workouts")
      .select("id,name,started_at,duration_min,kcal,distance_km")
      .gte("started_at", start.toISOString())
      .lt("started_at", end.toISOString())
      .order("started_at"),
  ]);
  if (activity.error) throw activity.error;
  if (workouts.error) throw workouts.error;
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    activity: activity.data
      ? {
          active_kcal: n(activity.data.active_kcal),
          steps: n(activity.data.steps),
          exercise_min: n(activity.data.exercise_min),
          sleep_min: "sleep_min" in activity.data ? n(activity.data.sleep_min) : null,
          synced_at: activity.data.synced_at,
        }
      : null,
    workouts: (workouts.data ?? []).map((w) => ({
      ...w,
      duration_min: n(w.duration_min),
      kcal: n(w.kcal),
      distance_km: n(w.distance_km),
    })),
  };
}
export async function hasHealthKey(): Promise<boolean> {
  const { data, error } = await supabase.from("health_keys").select("created_at").maybeSingle();
  if (error) throw error;
  return !!data;
}
// Makes a new sync key (replacing any old one) and returns it. Only its hash
// is stored, so the key can be shown this once.
export async function createHealthKey(): Promise<string> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Sign in to connect Apple Health.");
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const key = "st_" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const { error } = await supabase
    .from("health_keys")
    .upsert({ user_id: auth.user.id, key_hash: await sha256Hex(key), created_at: new Date().toISOString() });
  if (error) throw error;
  // Syncs without a date count toward "today" in this time zone.
  await supabase
    .from("profiles")
    .upsert({ id: auth.user.id, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  return key;
}
export async function deleteHealthKey() {
  const { error } = await supabase.from("health_keys").delete().not("user_id", "is", null);
  if (error) throw error;
}
