"use client";

import { useEffect, useState } from "react";
import { getSavedMeals, logSavedMeal, type SavedMeal } from "@/lib/data";
import { feedback } from "@/lib/feedback";
import { snackError } from "@/lib/snackbar";
import type { MealType } from "@/components/ui/types";
import Icon from "@/components/ui/Icon";
import RatingChip from "@/components/ui/RatingChip";
import { scoreMeal, useRatingGoals } from "@/lib/rating";
import { usePlan } from "@/lib/goalPlan";

// Rough high-protein options, used when no saved meal fits what's left.
const PROTEIN_IDEAS: { name: string; kcal: number; protein: number; bulk?: boolean }[] = [
  { name: "6 egg whites", kcal: 100, protein: 22 },
  { name: "Whey with water, 1 scoop", kcal: 120, protein: 24 },
  { name: "Greek yogurt, 200 g", kcal: 150, protein: 18 },
  { name: "3 boiled eggs", kcal: 210, protein: 18 },
  { name: "Soya chunk curry, 50 g dry", kcal: 200, protein: 26 },
  { name: "Grilled chicken, 150 g", kcal: 250, protein: 46 },
  { name: "Tawa fish fry, 150 g", kcal: 280, protein: 32 },
  { name: "Paneer bhurji, 100 g paneer", kcal: 300, protein: 19 },
  { name: "Kadala curry, 1 katori", kcal: 210, protein: 11 },
  // Denser picks that help a bulk reach its calories too.
  { name: "Banana peanut butter milkshake", kcal: 450, protein: 20, bulk: true },
  { name: "Chicken biryani, half plate, with raita", kcal: 520, protein: 30, bulk: true },
  { name: "2 egg omelette with 2 chapatis", kcal: 420, protein: 20, bulk: true },
  { name: "Whey with milk and oats", kcal: 400, protein: 35, bulk: true },
];

const sum = (meal: SavedMeal, key: "kcal" | "protein_g") =>
  meal.items.reduce((n, item) => n + Number(item[key] || 0), 0);

// Today screen: what's left of today's budget, and up to three saved meals
// that fit it, most protein first. One tap logs one.
export default function FitsToday({
  kcalLeft,
  proteinLeft,
  mealType,
  onLogged,
}: {
  kcalLeft: number;
  proteinLeft: number;
  mealType?: MealType;
  onLogged: (kcal: number) => void;
}) {
  const [saved, setSaved] = useState<SavedMeal[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const goals = useRatingGoals();
  const { plan } = usePlan();

  useEffect(() => {
    let live = true;
    getSavedMeals()
      .then((rows) => live && setSaved(rows))
      .catch(() => live && setSaved([]));
    return () => {
      live = false;
    };
  }, []);

  if (kcalLeft < 100) return null;
  // Best first for the plan: the same meal score the app shows after a snap.
  const before = {
    kcal: Math.max(0, goals.goal_kcal - kcalLeft),
    protein_g: Math.max(0, goals.goal_protein_g - proteinLeft),
  };
  const fits = (saved ?? [])
    .map((meal) => ({
      meal,
      kcal: sum(meal, "kcal"),
      protein: sum(meal, "protein_g"),
      score: scoreMeal(meal.items, { goals, plan, before }),
    }))
    .filter((m) => m.kcal > 0 && m.kcal <= kcalLeft)
    .sort((a, b) => (b.score?.score ?? 0) - (a.score?.score ?? 0) || b.protein - a.protein || b.kcal - a.kcal)
    .slice(0, 3);

  const log = async (meal: SavedMeal) => {
    setBusy(meal.id);
    try {
      const kcal = await logSavedMeal(meal, mealType ?? meal.meal_type);
      feedback("pop");
      onLogged(kcal);
    } catch (e) {
      snackError(e instanceof Error ? e.message : "Couldn't log that meal.");
    } finally {
      setBusy(null);
    }
  };

  const protein = Math.round(proteinLeft);
  // With a real protein gap, three rough options that fit, most protein per calorie first.
  const ideas =
    protein >= 15
      ? PROTEIN_IDEAS.filter((idea) => idea.kcal <= kcalLeft && (plan === "gain" || !idea.bulk))
          // A cut wants the most protein per calorie; a bulk wants the most protein.
          .sort((a, b) =>
            plan === "gain"
              ? b.protein - a.protein || b.kcal - a.kcal
              : b.protein / b.kcal - a.protein / a.kcal,
          )
          .slice(0, 3)
      : [];
  return (
    <section className="card p-4" aria-label="Left for today">
      <p className="font-bold">
        {Math.round(kcalLeft).toLocaleString()} kcal
        {protein > 0 ? ` and ${protein} g protein` : ""} left
      </p>
      {fits.length > 0 ? (
        <>
          <p className="text-sm text-muted">Saved meals that fit</p>
          <ul className="mt-2 flex flex-col gap-2">
            {fits.map(({ meal, kcal, protein, score }) => (
              <li key={meal.id}>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void log(meal)}
                  className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-surface-2 px-3 py-2 text-left disabled:opacity-60"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{meal.name}</span>
                    <span className="text-xs text-muted tabular-nums">
                      {Math.round(kcal)} kcal · {Math.round(protein)} g protein
                    </span>
                  </span>
                  {score && <RatingChip rating={score} />}
                  <span className="inline-flex items-center gap-1 text-sm font-semibold text-brand">
                    {busy === meal.id ? (
                      "Logging…"
                    ) : (
                      <>
                        <Icon name="plus" size={16} />
                        Log
                      </>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        saved !== null && (
          <>
            <p className="text-sm text-muted">
              {saved.length
                ? "None of your saved meals fit what's left."
                : "Open a meal you eat often and tap Save as favourite. Ones that fit will show here."}
            </p>
            {ideas.length > 0 && (
              <>
                <p className="mt-3 text-sm font-semibold">Protein ideas that fit</p>
                <ul className="mt-1 flex flex-col gap-1 text-sm">
                  {ideas.map((idea) => (
                    <li key={idea.name} className="flex justify-between gap-3">
                      <span className="min-w-0 truncate">{idea.name}</span>
                      <span className="shrink-0 text-muted tabular-nums">
                        {idea.kcal} kcal · {idea.protein} g
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )
      )}
    </section>
  );
}
