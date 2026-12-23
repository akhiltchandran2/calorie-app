// Pure scoring, shared by the app and the server (the Claude connector), so a meal gets
// the same score everywhere. No React and no browser APIs here.
import type { Goals } from "@/lib/data";

const DEFAULT_GOALS: Pick<Goals, "goal_kcal" | "goal_protein_g"> = { goal_kcal: 2000, goal_protein_g: 120 };

// A 1-10 score for one food against the daily plan. Worked out from the food's own
// numbers, so every food gets one at once, offline too, with no AI call.
// The coach explains a rating in words when asked.

export type RatableFood = {
  name?: string;
  kcal: number;
  protein_g: number;
  carbs_g?: number;
  fat_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
};

export type Rating = {
  score: number; // 1-10
  label: "Great fit" | "Good" | "Okay" | "Go easy" | "Light";
  tone: "great" | "good" | "okay" | "low";
  reasons: string[]; // at most 2 short phrases, best first
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// What the user is working towards. Saved on their account (see goalPlan.ts), read by
// the app, the coach and the Claude connector.
export const PLANS = ["lose", "maintain", "gain"] as const;
export type Plan = (typeof PLANS)[number];
export const PLAN_LABEL: Record<Plan, string> = {
  lose: "Lose weight",
  maintain: "Maintain",
  gain: "Bulk up",
};
// "Fits your cut", "Fits maintaining", "Fits your bulk".
export const PLAN_FOR: Record<Plan, string> = {
  lose: "your cut",
  maintain: "maintaining",
  gain: "your bulk",
};
export const isPlan = (value: unknown): value is Plan => (PLANS as readonly unknown[]).includes(value);

// A meal judged against the plan and what was already eaten that day.
export type MealContext = {
  goals: Pick<Goals, "goal_kcal" | "goal_protein_g">;
  plan: Plan;
  // Eaten earlier the same day, not counting this meal.
  before: { kcal: number; protein_g: number };
};
export type MealScore = Rating & { plan: Plan; remainingAfter: number };

const fmt = (n: number) => Math.round(n).toLocaleString("en-IN");

export function rateFood(
  food: RatableFood,
  goals: Pick<Goals, "goal_kcal" | "goal_protein_g"> = DEFAULT_GOALS,
  // "day": the food is a whole day's total, so judge it against the goal, not as a portion.
  // "meal": a meal judged against the plan and what's left today (needs `meal`).
  scope: "food" | "day" | "meal" = "food",
  meal?: MealContext,
): Rating {
  const kcal = Math.max(0, Number(food.kcal) || 0);
  const protein = Math.max(0, Number(food.protein_g) || 0);
  const fat = Math.max(0, Number(food.fat_g) || 0);
  const fiber = Math.max(0, Number(food.fiber_g) || 0);
  const sugar = Math.max(0, Number(food.sugar_g) || 0);
  const sodium = Math.max(0, Number(food.sodium_mg) || 0);

  // Water, black tea or coffee, a squeeze of lemon: nothing to judge.
  if (kcal < 25) return { score: 7, label: "Light", tone: "good", reasons: ["Barely any calories"] };

  const good: [number, string][] = [];
  const bad: [number, string][] = [];
  let score = 4.5;

  // Protein against the plan's pace: grams of protein per 100 kcal that would hit the
  // protein goal exactly at the calorie goal (140 g in 1,860 kcal is about 7.5 g).
  const pace = goals.goal_kcal > 0 ? (goals.goal_protein_g / goals.goal_kcal) * 100 : 6;
  const density = (protein / kcal) * 100;
  if (density >= pace) {
    score += 3;
    good.push([3, "High protein"]);
  } else if (density >= pace * 0.6) {
    score += 1.5;
    good.push([1.5, "Decent protein"]);
  } else if (density < pace * 0.3) {
    score -= 1;
    bad.push([1, "Little protein"]);
  } else {
    bad.push([0, "Light on protein"]); // a note only; no effect on the score
  }

  // Fibre per 100 kcal.
  const fiberDensity = (fiber / kcal) * 100;
  if (fiberDensity >= 2) {
    score += 1;
    good.push([1, "Good fibre"]);
  } else if (fiberDensity >= 1) score += 0.5;

  // Share of calories from sugar.
  const sugarShare = (sugar * 4) / kcal;
  if (sugarShare > 0.25) {
    score -= 1.5;
    bad.push([1.5, "Sugary"]);
  } else if (sugarShare > 0.15) score -= 0.5;

  // Fat-heavy with little protein: fried snacks, ghee-rich sweets.
  if ((fat * 9) / kcal > 0.4 && density < pace * 0.6) {
    score -= 1;
    bad.push([1, "Mostly fat"]);
  }

  // Salt per 100 kcal.
  if ((sodium / kcal) * 100 > 300) {
    score -= 1;
    bad.push([1, "Salty"]);
  }

  const share = goals.goal_kcal > 0 ? kcal / goals.goal_kcal : 0;
  if (scope === "meal" && meal) {
    const left = goals.goal_kcal - meal.before.kcal; // before this meal
    const after = left - kcal;
    const over = -after;
    const proteinLeft = goals.goal_protein_g - meal.before.protein_g;
    // Every plan wants the protein goal met.
    if (proteinLeft > 10 && protein >= Math.min(30, proteinLeft * 0.5)) {
      score += 1;
      good.push([1.2, `${Math.round(protein)} g toward your protein`]);
    }
    if (meal.plan === "lose") {
      if (left <= 0) {
        score -= 3;
        bad.push([3, "You'd already reached today's calories"]);
      } else if (over > goals.goal_kcal * 0.1) {
        score -= 3;
        bad.push([3, `Takes you ${fmt(over)} kcal over today`]);
      } else if (over > 0) {
        score -= 1.5;
        bad.push([2, `Takes you ${fmt(over)} kcal over today`]);
      } else if (left > 400 && kcal / left > 0.75) {
        score -= 0.5;
        bad.push([0.5, "Uses most of what's left today"]);
      }
      if (share > 0.4) {
        score -= 1;
        bad.push([1, "A big meal for a cut"]);
      }
    } else if (meal.plan === "maintain") {
      if (over > goals.goal_kcal * 0.1) {
        score -= 2;
        bad.push([2, `Takes you ${fmt(over)} kcal over today`]);
      } else if (over > 0) score -= 0.5;
      if (share > 0.45) {
        score -= 0.5;
        bad.push([0.5, "A big share of the day"]);
      }
    } else {
      // Bulking: eating enough matters; going a little over is fine.
      if (over > goals.goal_kcal * 0.15) {
        score -= 1;
        bad.push([1, `${fmt(over)} kcal past today, even for a bulk`]);
      }
      if (share >= 0.25 && density >= pace * 0.6) {
        score += 1;
        good.push([1, "A solid meal for a bulk"]);
      } else if (share < 0.08) {
        score -= 0.5;
        bad.push([0.5, "Small for a bulk"]);
      }
    }
  } else if (scope === "day") {
    // A day is judged on going over the calorie goal, not on its size.
    if (share > 1.1) {
      score -= 1.5;
      bad.push([1.5, "Over your calories"]);
    }
  } else {
    // Portion against the whole day.
    if (share > 0.4) {
      score -= 1.5;
      bad.push([1.5, "Big share of the day"]);
    } else if (share > 0.25) score -= 0.5;

    // A small item (a chai, a biscuit) moves the day only a little, so its score is
    // pulled halfway towards neutral.
    if (kcal < 120) score = (score + 6) / 2;
  }

  const final = Math.round(clamp(score, 1, 10));
  const sorted = (list: [number, string][]) => list.sort((a, b) => b[0] - a[0]).map(([, text]) => text);
  // One thing that helps and one that hurts when there are both, so a good score still
  // says it goes over; lead with what helps on a good score and with what hurts on a low one.
  const [topGood, ...moreGood] = sorted(good);
  const [topBad, ...moreBad] = sorted(bad);
  const pair = final >= 6 ? [topGood, topBad] : [topBad, topGood];
  const reasons = [
    ...pair.filter(Boolean),
    ...(final >= 6 ? [...moreGood, ...moreBad] : [...moreBad, ...moreGood]),
  ];
  const label = final >= 8 ? "Great fit" : final >= 6 ? "Good" : final >= 4 ? "Okay" : "Go easy";
  const tone = final >= 8 ? "great" : final >= 6 ? "good" : final >= 4 ? "okay" : "low";
  return { score: final, label, tone, reasons: reasons.slice(0, 2) };
}

// A meal's score: its foods weighted by calories, so the rice counts more than the pickle.
export function rateMeal(
  items: RatableFood[],
  goals?: Pick<Goals, "goal_kcal" | "goal_protein_g">,
  scope: "food" | "day" = "food",
): Rating | null {
  const real = items.filter((item) => Number(item.kcal) > 0);
  if (!real.length) return null;
  const sum = real.reduce(
    (total, item) => ({
      kcal: total.kcal + Number(item.kcal || 0),
      protein_g: total.protein_g + Number(item.protein_g || 0),
      fat_g: total.fat_g + Number(item.fat_g || 0),
      fiber_g: total.fiber_g + Number(item.fiber_g || 0),
      sugar_g: total.sugar_g + Number(item.sugar_g || 0),
      sodium_mg: total.sodium_mg + Number(item.sodium_mg || 0),
    }),
    { kcal: 0, protein_g: 0, fat_g: 0, fiber_g: 0, sugar_g: 0, sodium_mg: 0 },
  );
  return rateFood(sum, goals, scope);
}

const sumFoods = (items: RatableFood[]) =>
  items
    .filter((item) => Number(item.kcal) > 0)
    .reduce(
      (total, item) => ({
        kcal: total.kcal + Number(item.kcal || 0),
        protein_g: total.protein_g + Number(item.protein_g || 0),
        fat_g: total.fat_g + Number(item.fat_g || 0),
        fiber_g: total.fiber_g + Number(item.fiber_g || 0),
        sugar_g: total.sugar_g + Number(item.sugar_g || 0),
        sodium_mg: total.sodium_mg + Number(item.sodium_mg || 0),
      }),
      { kcal: 0, protein_g: 0, fat_g: 0, fiber_g: 0, sugar_g: 0, sodium_mg: 0 },
    );

// A meal's score for the user's plan: the food itself, plus how it sits with the
// calories left today and whether they're cutting, maintaining or bulking.
export function scoreMeal(items: RatableFood[], context: MealContext): MealScore | null {
  const sum = sumFoods(items);
  if (sum.kcal <= 0) return null;
  const rating = rateFood(sum, context.goals, "meal", context);
  return {
    ...rating,
    plan: context.plan,
    remainingAfter: Math.round(context.goals.goal_kcal - context.before.kcal - sum.kcal),
  };
}

// Each meal of one day scored in time order, so each sees only what was eaten before it.
export function scoreDayMeals<M extends { eaten_at: string; meal_items: RatableFood[] }>(
  meals: M[],
  goals: MealContext["goals"],
  plan: Plan,
): Map<M, MealScore | null> {
  const scores = new Map<M, MealScore | null>();
  const before = { kcal: 0, protein_g: 0 };
  for (const meal of [...meals].sort((a, b) => a.eaten_at.localeCompare(b.eaten_at))) {
    scores.set(meal, scoreMeal(meal.meal_items, { goals, plan, before: { ...before } }));
    const sum = sumFoods(meal.meal_items);
    before.kcal += sum.kcal;
    before.protein_g += sum.protein_g;
  }
  return scores;
}
