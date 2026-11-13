// Weight trend and an intake-based estimate of daily energy expenditure.
//
// Expenditure = average intake on logged days - energy implied by the change
// in trend weight (7,700 kcal per kg), over a window that ends yesterday
// (today is still being logged). The trend is an exponential moving average,
// so single noisy weigh-ins barely move it.

type Weight = { measured_on: string; kg: number };
type DayIntake = { date: string; meals: number; kcal: number };

const dateKey = (date: Date) => date.toLocaleDateString("en-CA");
const dateFromKey = (key: string) => new Date(`${key}T12:00:00`);

export const KCAL_PER_KG = 7700;
export const WINDOW_DAYS = 28;
const MIN_SPAN_DAYS = 14;
const MIN_WEIGH_INS = 3;
const MIN_LOGGED_SHARE = 0.6;

// One point per day for the last `days` days up to `today`: the weigh-in that
// day (if any) and the trend, carried forward between weigh-ins.
export function getTrend(weights: Weight[], days: number, today = new Date()) {
  const byDate = new Map(weights.map((weight) => [weight.measured_on, weight.kg]));
  const start = new Date(today);
  start.setDate(start.getDate() - days + 1);
  const first = weights[0] ? dateFromKey(weights[0].measured_on) : start;
  const cursor = first < start ? first : start;
  let previous: number | null = null;
  let carriedRaw: number | null = null;
  const points: { date: string; raw: number | null; trend: number | null }[] = [];

  // Compare calendar dates, not times: weigh-in dates are parsed at noon.
  const last = dateKey(today);
  const firstShown = dateKey(start);
  for (let day = new Date(cursor); dateKey(day) <= last; day.setDate(day.getDate() + 1)) {
    const date = dateKey(day);
    const raw = byDate.get(date) ?? null;
    if (raw !== null) carriedRaw = raw;
    if (carriedRaw !== null)
      previous = previous === null ? carriedRaw : previous + 0.1 * (carriedRaw - previous);
    if (date >= firstShown) points.push({ date, raw, trend: previous });
  }
  return points;
}

export type Expenditure =
  | {
      ready: true;
      kcal: number; // estimated daily expenditure
      days: number; // window length used
      loggedDays: number;
      avgIntake: number;
      trendChangeKg: number; // over the window
    }
  | { ready: false; weighIns: number; loggedDays: number; days: number; reason: string };

export function estimateExpenditure(weights: Weight[], intake: DayIntake[], today = new Date()): Expenditure {
  const end = new Date(today);
  end.setDate(end.getDate() - 1); // yesterday: today's log is incomplete
  const points = getTrend(weights, WINDOW_DAYS, end);
  // The window starts at the first day with a trend value (the first weigh-in
  // if it falls inside the window).
  const startIndex = points.findIndex((p) => p.trend !== null);
  const usable = startIndex < 0 ? [] : points.slice(startIndex);
  const days = usable.length;
  const dates = new Set(usable.map((p) => p.date));
  const weighIns = usable.filter((p) => p.raw !== null).length;
  const logged = intake.filter((d) => dates.has(d.date) && d.meals > 0 && d.kcal > 0);

  const notReady = (reason: string): Expenditure => ({
    ready: false,
    weighIns,
    loggedDays: logged.length,
    days,
    reason,
  });
  if (days < MIN_SPAN_DAYS) return notReady(`Needs ${MIN_SPAN_DAYS} days of weight history.`);
  if (weighIns < MIN_WEIGH_INS) return notReady(`Needs at least ${MIN_WEIGH_INS} weigh-ins.`);
  if (logged.length < Math.ceil(days * MIN_LOGGED_SHARE))
    return notReady(`Needs meals logged on most days (${Math.ceil(days * MIN_LOGGED_SHARE)} of ${days}).`);

  const avgIntake = logged.reduce((sum, d) => sum + d.kcal, 0) / logged.length;
  const trendChangeKg = usable.at(-1)!.trend! - usable[0].trend!;
  const kcal = avgIntake - (trendChangeKg * KCAL_PER_KG) / days;
  if (!(kcal >= 1000 && kcal <= 6000)) return notReady("The numbers look off. Check for missed meals.");
  return { ready: true, kcal, days, loggedDays: logged.length, avgIntake, trendChangeKg };
}

// Weekly weight change options, in kg per week.
export const RATES = [-0.5, -0.25, 0, 0.25] as const;
export type Rate = (typeof RATES)[number];

export function targetFor(expenditure: number, rate: number) {
  return Math.max(1200, Math.round((expenditure + (rate * KCAL_PER_KG) / 7) / 10) * 10);
}

// The rate whose target is closest to the current goal.
export function closestRate(expenditure: number, goalKcal: number): Rate {
  return RATES.reduce((best, r) =>
    Math.abs(targetFor(expenditure, r) - goalKcal) < Math.abs(targetFor(expenditure, best) - goalKcal)
      ? r
      : best,
  );
}

// New macro goals for a calorie target: protein stays, carbs and fat share
// the rest in their current proportion, rounded to 5 g.
export function scaleGoals<
  G extends { goal_kcal: number; goal_protein_g: number; goal_carbs_g: number; goal_fat_g: number },
>(goals: G, kcal: number): G {
  const rest = kcal - goals.goal_protein_g * 4;
  const carbsKcal = goals.goal_carbs_g * 4;
  const fatKcal = goals.goal_fat_g * 9;
  if (rest <= 0 || carbsKcal + fatKcal <= 0) return { ...goals, goal_kcal: kcal };
  const share = carbsKcal / (carbsKcal + fatKcal);
  const round5 = (n: number) => Math.max(0, Math.round(n / 5) * 5);
  return {
    ...goals,
    goal_kcal: kcal,
    goal_carbs_g: round5((rest * share) / 4),
    goal_fat_g: round5((rest * (1 - share)) / 9),
  };
}
