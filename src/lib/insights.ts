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
