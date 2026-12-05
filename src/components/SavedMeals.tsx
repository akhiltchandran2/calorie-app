"use client";

import { useEffect, useState } from "react";
import Sheet from "@/components/ui/Sheet";
import Icon from "@/components/ui/Icon";
import {
  deleteSavedMeal,
  getMeals,
  getSavedMeals,
  logAgain,
  logSavedMeal,
  type Meal,
  type SavedMeal,
} from "@/lib/data";

const mealName = (meal: Meal) => meal.title || meal.meal_items.map((i) => i.name).join(", ") || "Meal";

// Distinct meals from the last two weeks, newest first, so a usual breakfast
// can be logged again in one tap.
async function getRecentMeals(): Promise<Meal[]> {
  const end = new Date();
  const start = new Date(end.getTime() - 14 * 86400000);
  const seen = new Set<string>();
  return (await getMeals(start, end))
    .filter((meal) => {
      const key = mealName(meal).toLowerCase();
      if (!meal.meal_items.length || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 6);
}
import { useSnackError } from "@/lib/snackbar";
import { deleteWithUndo } from "@/lib/undo";

export default function SavedMeals({
  open,
  onClose,
  onLogged,
}: {
  open: boolean;
  onClose: () => void;
  onLogged: (kcal: number) => void;
}) {
  const [meals, setMeals] = useState<SavedMeal[]>([]);
  const [recent, setRecent] = useState<Meal[]>([]);
  const [error, setError] = useState("");
  useSnackError(error);
  const [busy, setBusy] = useState("");
  useEffect(() => {
    if (!open) return;
    let active = true;
    getRecentMeals().then(
      (rows) => active && setRecent(rows),
      () => active && setRecent([]),
    );
    getSavedMeals().then(
      (rows) => {
        if (active) {
          setMeals(rows);
          setError("");
        }
      },
      (e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : "Could not load saved meals");
      },
    );
    return () => {
      active = false;
    };
  }, [open]);

  async function log(meal: SavedMeal) {
    setBusy(meal.id);
    try {
      onLogged(await logSavedMeal(meal));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not log meal");
    } finally {
      setBusy("");
    }
  }
  async function relog(meal: Meal) {
    setBusy(meal.id);
    try {
      onLogged(await logAgain(meal));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not log meal");
    } finally {
      setBusy("");
    }
  }
  // Removes it at once; Undo in the snackbar brings it back.
  function remove(meal: SavedMeal) {
    setMeals((current) => current.filter((item) => item.id !== meal.id));
    deleteWithUndo(`Deleted “${meal.name}”`, () => deleteSavedMeal(meal.id), {
      onUndo: () =>
        setMeals((current) =>
          current.some((item) => item.id === meal.id)
            ? current
            : [...current, meal].sort((a, b) => b.created_at.localeCompare(a.created_at)),
        ),
      onError: (e) => setError(e instanceof Error ? e.message : "Could not delete meal"),
    });
  }

  return (
    <Sheet open={open} onClose={onClose} title="Saved meals">
      {recent.length > 0 && (
        <section aria-label="Recent meals" className="mb-4">
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted">
            <Icon name="recent" size={14} />
            Recent · tap to log again
          </h3>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {recent.map((meal) => {
              const kcal = meal.meal_items.reduce((n, item) => n + Number(item.kcal || 0), 0);
              return (
                <button
                  key={meal.id}
                  type="button"
                  disabled={!!busy}
                  onClick={() => void relog(meal)}
                  className="card flex min-h-16 w-40 shrink-0 flex-col justify-between gap-1 p-3 text-left"
                  style={{ boxShadow: `inset 3px 0 0 var(--meal-${meal.meal_type})` }}
                >
                  <span className="line-clamp-2 text-sm font-semibold leading-snug">{mealName(meal)}</span>
                  <span className="text-xs text-muted tabular-nums">
                    {busy === meal.id ? "Logging…" : `${Math.round(kcal)} kcal`}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      {meals.length > 0 && (
        <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted">
          <Icon name="star" size={14} />
          Favourites
        </h3>
      )}
      {meals.length === 0 && !error ? (
        <p className="py-5 text-sm text-muted">Save a meal as favourite from its details.</p>
      ) : (
        <ul className="max-h-[60vh] space-y-2 overflow-y-auto">
          {meals.map((meal) => {
            const kcal = meal.items.reduce((sum, item) => sum + Number(item.kcal || 0), 0);
            return (
              <li key={meal.id} className="card flex items-center gap-2 p-3">
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => void log(meal)}
                  className="min-h-11 min-w-0 flex-1 text-left"
                >
                  <span className="block font-semibold">{meal.name}</span>
                  <span className="text-sm text-muted">
                    {Math.round(kcal)} kcal · {meal.items.length} {meal.items.length === 1 ? "item" : "items"}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${meal.name}`}
                  disabled={!!busy}
                  onClick={() => remove(meal)}
                  className="btn-ghost min-h-11 min-w-11"
                >
                  <Icon name="trash" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
