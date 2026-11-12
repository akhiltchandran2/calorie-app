"use client";

import { useEffect, useState } from "react";
import Sheet from "@/components/ui/Sheet";
import Icon from "@/components/ui/Icon";
import { deleteSavedMeal, getSavedMeals, logSavedMeal, type SavedMeal } from "@/lib/data";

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
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  useEffect(() => {
    if (!open) return;
    let active = true;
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
  async function remove(meal: SavedMeal) {
    if (!window.confirm(`Delete “${meal.name}” from saved meals?`)) return;
    setBusy(meal.id);
    try {
      await deleteSavedMeal(meal.id);
      setMeals((current) => current.filter((item) => item.id !== meal.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete meal");
    } finally {
      setBusy("");
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Saved meals">
      {error && (
        <p role="alert" className="mb-3 text-sm text-red-600">
          {error}
        </p>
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
                  onClick={() => void remove(meal)}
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
