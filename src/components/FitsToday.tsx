"use client";

import { useEffect, useState } from "react";
import { getSavedMeals, logSavedMeal, type SavedMeal } from "@/lib/data";
import { feedback } from "@/lib/feedback";
import { snackError } from "@/lib/snackbar";
import type { MealType } from "@/components/ui/types";
import Icon from "@/components/ui/Icon";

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
  const fits = (saved ?? [])
    .map((meal) => ({ meal, kcal: sum(meal, "kcal"), protein: sum(meal, "protein_g") }))
    .filter((m) => m.kcal > 0 && m.kcal <= kcalLeft)
    .sort((a, b) => b.protein - a.protein || b.kcal - a.kcal)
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
            {fits.map(({ meal, kcal, protein }) => (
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
          <p className="text-sm text-muted">
            {saved.length
              ? "None of your saved meals fit what's left."
              : "Open a meal you eat often and tap Save as favourite. Ones that fit will show here."}
          </p>
        )
      )}
    </section>
  );
}
