import { supabase } from "@/lib/supabase";
import { getDayTotals, getWeights, type DayTotals, type Goals } from "@/lib/data";
import { getTrend } from "@/lib/target";

export type TopFood = { name: string; count: number; kcal: number; protein_g: number; sodium_mg: number };
export type WeekSummary = {
  days: DayTotals[]; // the 7 days, oldest first
  daysLogged: number;
  averageKcal: number;
  averageProtein: number;
  overDays: number; // more than 5% over the calorie budget, as in the date strip
  proteinGoalDays: number;
  frozenDays: string[]; // missed days a streak freeze covered
  trendWeightChange: number | null;
  averageWater: number | null;
};

const startOfDay = (date: Date) => {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
};

export async function getTopFoods(days = 14): Promise<TopFood[]> {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - days);
  const { data, error } = await supabase
    .from("meal_items")
    .select("name,kcal,protein_g,sodium_mg,meals!inner(eaten_at)")
    .gte("meals.eaten_at", start.toISOString())
    .lt("meals.eaten_at", end.toISOString());
  if (error) throw error;
  const foods = new Map<string, TopFood>();
  for (const row of (data ?? []) as unknown as Omit<TopFood, "count">[]) {
    const name = row.name.trim();
    const key = name.toLocaleLowerCase();
    if (!key) continue;
    const food = foods.get(key) ?? { name, count: 0, kcal: 0, protein_g: 0, sodium_mg: 0 };
    food.count++;
    food.kcal += Number(row.kcal || 0);
    food.protein_g += Number(row.protein_g || 0);
    food.sodium_mg += Number(row.sodium_mg || 0);
    foods.set(key, food);
  }
  return [...foods.values()];
}

export const FREEZES_PER_MONTH = 3;

// Counts the logging streak. Up to 3 missed days per calendar month are
// frozen automatically: they keep the streak alive but don't add to it.
// Today never breaks the streak, since there is still time to log.
export function countStreakWithFreeze(loggedDays: Set<string>, today = new Date()) {
  const key = (d: Date) => d.toLocaleDateString("en-CA");
  const cursor = startOfDay(today);
  if (!loggedDays.has(key(cursor))) cursor.setDate(cursor.getDate() - 1);
  const perMonth = new Map<string, number>();
  const frozenDays: string[] = [];
  let pending: string[] = []; // misses that only count once an earlier logged day bridges them
  let days = 0;
  for (let i = 0; i < 367; i++) {
    const day = key(cursor);
    if (loggedDays.has(day)) {
      days++;
      frozenDays.push(...pending);
      pending = [];
    } else {
      const month = day.slice(0, 7);
      const used = (perMonth.get(month) ?? 0) + 1;
      if (used > FREEZES_PER_MONTH) break;
      perMonth.set(month, used);
      pending.push(day);
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  const thisMonth = key(startOfDay(today)).slice(0, 7);
  const usedThisMonth = frozenDays.filter((d) => d.startsWith(thisMonth)).length;
  return {
    days,
    freezesUsed: frozenDays.length,
    frozenDays,
    freezesLeft: FREEZES_PER_MONTH - usedThisMonth,
  };
}

export async function getStreakWithFreeze(today = new Date()) {
  const start = startOfDay(today);
  start.setDate(start.getDate() - 366);
  const end = startOfDay(today);
  end.setDate(end.getDate() + 1);
  const { data, error } = await supabase
    .from("meals")
    .select("eaten_at")
    .gte("eaten_at", start.toISOString())
    .lt("eaten_at", end.toISOString());
  if (error) throw error;
  const loggedDays = new Set((data ?? []).map((meal) => new Date(meal.eaten_at).toLocaleDateString("en-CA")));
  return countStreakWithFreeze(loggedDays, today);
}

// The 7 days before `weekEnd` (exclusive, local midnight).
export async function getWeekSummary(weekEnd: Date, goals: Goals): Promise<WeekSummary> {
  const end = startOfDay(weekEnd);
  const start = new Date(end);
  start.setDate(start.getDate() - 7);
  const [totals, streak] = await Promise.all([
    getDayTotals(start, end),
    getStreakWithFreeze().catch(() => null),
  ]);
  const inWeek = new Set(totals.map((day) => day.date));
  const logged = totals.filter((day) => day.meals > 0);
  const average = (key: "kcal" | "protein_g") =>
    logged.length ? logged.reduce((sum, day) => sum + day[key], 0) / logged.length : 0;
  let trendWeightChange: number | null = null;
  try {
    const weights = await getWeights(180);
    const trend = getTrend(weights, 180, new Date(end.getTime() - 86400000));
    const first = trend.find(
      (point) => point.date >= start.toLocaleDateString("en-CA") && point.trend !== null,
    );
    const last = trend
      .filter((point) => point.date < end.toLocaleDateString("en-CA") && point.trend !== null)
      .at(-1);
    if (first?.trend != null && last?.trend != null) trendWeightChange = last.trend - first.trend;
  } catch {
    // Weight history is optional for this summary.
  }
  let averageWater: number | null = null;
  try {
    const { data, error } = await supabase
      .from("water")
      .select("logged_on,ml")
      .gte("logged_on", start.toLocaleDateString("en-CA"))
      .lt("logged_on", end.toLocaleDateString("en-CA"));
    if (error) throw error;
    if (data?.length) averageWater = data.reduce((sum, day) => sum + Number(day.ml || 0), 0) / data.length;
  } catch {
    // Older databases may not have the optional water table.
  }
  return {
    days: totals,
    daysLogged: logged.length,
    averageKcal: average("kcal"),
    averageProtein: average("protein_g"),
    overDays: logged.filter((day) => day.kcal > goals.goal_kcal * 1.05).length,
    frozenDays: (streak?.frozenDays ?? []).filter((day) => inWeek.has(day)),
    proteinGoalDays: logged.filter((day) => day.protein_g >= goals.goal_protein_g).length,
    trendWeightChange,
    averageWater,
  };
}

// What pushes the day over budget: calories by weekday, and how much bigger each
// meal is on over days than on other days. Over uses the app's own rule (5% grace).
export type MealSlot = "breakfast" | "lunch" | "dinner" | "snack";
export type Patterns = {
  loggedDays: number;
  overDays: number;
  weekdays: { label: string; avg: number; logged: number; over: number }[]; // Monday first
  meals: { type: MealSlot; usual: number; onOver: number; delta: number }[];
};

export async function getPatterns(goalKcal: number, days = 28): Promise<Patterns> {
  const end = new Date();
  end.setHours(0, 0, 0, 0); // up to the start of today: today isn't over yet
  const start = new Date(end);
  start.setDate(start.getDate() - days);
  const { data, error } = await supabase
    .from("meals")
    .select("eaten_at,meal_type,meal_items(kcal)")
    .gte("eaten_at", start.toISOString())
    .lt("eaten_at", end.toISOString());
  if (error) throw error;
  const slots: MealSlot[] = ["breakfast", "lunch", "dinner", "snack"];
  const byDay = new Map<string, { dow: number; kcal: number; slot: Record<MealSlot, number> }>();
  for (const meal of (data ?? []) as {
    eaten_at: string;
    meal_type: string;
    meal_items: { kcal: number }[];
  }[]) {
    const at = new Date(meal.eaten_at);
    const key = at.toLocaleDateString("en-CA");
    const day = byDay.get(key) ?? {
      dow: (at.getDay() + 6) % 7,
      kcal: 0,
      slot: { breakfast: 0, lunch: 0, dinner: 0, snack: 0 },
    };
    const kcal = meal.meal_items.reduce((n, i) => n + Number(i.kcal || 0), 0);
    day.kcal += kcal;
    const slot = (slots as string[]).includes(meal.meal_type) ? (meal.meal_type as MealSlot) : "snack";
    day.slot[slot] += kcal;
    byDay.set(key, day);
  }
  const logged = [...byDay.values()].filter((d) => d.kcal > 0);
  const isOver = (kcal: number) => kcal > goalKcal * 1.05;
  const over = logged.filter((d) => isOver(d.kcal));
  const rest = logged.filter((d) => !isOver(d.kcal));
  const mean = (rows: number[]) => (rows.length ? rows.reduce((n, v) => n + v, 0) / rows.length : 0);
  const labels = [1, 2, 3, 4, 5, 6, 7].map((d) =>
    new Date(2024, 0, d).toLocaleDateString(undefined, { weekday: "short" }),
  ); // Jan 1 2024 was a Monday
  return {
    loggedDays: logged.length,
    overDays: over.length,
    weekdays: labels.map((label, dow) => {
      const rows = logged.filter((d) => d.dow === dow);
      return {
        label,
        avg: mean(rows.map((d) => d.kcal)),
        logged: rows.length,
        over: rows.filter((d) => isOver(d.kcal)).length,
      };
    }),
    meals: slots
      .map((type) => {
        const usual = mean(rest.map((d) => d.slot[type]));
        const onOver = mean(over.map((d) => d.slot[type]));
        return { type, usual, onOver, delta: onOver - usual };
      })
      .filter((m) => m.usual > 0 || m.onOver > 0)
      .sort((a, b) => b.delta - a.delta),
  };
}
