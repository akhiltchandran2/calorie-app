"use client";

import { useEffect, useState } from "react";
import { DEFAULT_GOALS, getGoals, type Goals } from "@/lib/data";

// A 1-10 score for one food against the daily plan. Worked out on the device from the
// food's own numbers, so every food gets one at once, offline too, with no AI call.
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

export function rateFood(
  food: RatableFood,
  goals: Pick<Goals, "goal_kcal" | "goal_protein_g"> = DEFAULT_GOALS,
  // "day": the food is a whole day's total, so judge it against the goal, not as a portion.
  scope: "food" | "day" = "food",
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
  if (scope === "day") {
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
  // Lead with what helps on a good score and with what hurts on a low one.
  const reasons = final >= 6 ? [...sorted(good), ...sorted(bad)] : [...sorted(bad), ...sorted(good)];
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

// Goals for ratings, read once per app session.
let goalsCache: Goals | null = null;
let goalsRequest: Promise<Goals> | null = null;
export function useRatingGoals(): Goals {
  const [goals, setGoals] = useState<Goals>(goalsCache ?? DEFAULT_GOALS);
  useEffect(() => {
    if (goalsCache) return;
    let live = true;
    goalsRequest ??= getGoals()
      .then((value) => (goalsCache = value))
      .catch(() => {
        goalsRequest = null;
        return DEFAULT_GOALS;
      });
    void goalsRequest.then((value) => live && setGoals(value));
    return () => {
      live = false;
    };
  }, []);
  return goals;
}
// Call after the goals change, so the next rating uses the new ones.
export function forgetRatingGoals(goals?: Goals) {
  goalsCache = goals ?? null;
  goalsRequest = null;
}
