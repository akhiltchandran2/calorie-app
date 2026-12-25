"use client";

import { useState } from "react";
import { adjustMeal, type Meal } from "@/lib/data";
import { totals } from "@/lib/nutrition";
import { feedback } from "@/lib/feedback";
import { snackError } from "@/lib/snackbar";

const PORTIONS = [
  { scale: 0.5, label: "½×" },
  { scale: 1, label: "1×" },
  { scale: 1.5, label: "1½×" },
  { scale: 2, label: "2×" },
];
const TYPES: Meal["meal_type"][] = ["breakfast", "lunch", "dinner", "snack"];
const dayKey = (d: Date) => d.toLocaleDateString("en-CA");

// Meal sheet: fix the portion, meal type or day of a logged meal in place,
// without logging it again. Keeps the time of day when moving it.
export default function MealAdjust({
  meal,
  onSaved,
}: {
  meal: Meal;
  onSaved: (message: string, day: Date) => void;
}) {
  const eaten = new Date(meal.eaten_at);
  const [scale, setScale] = useState(1);
  const [type, setType] = useState(meal.meal_type);
  const [day, setDay] = useState(dayKey(eaten));
  const [saving, setSaving] = useState(false);
  const changed = scale !== 1 || type !== meal.meal_type || day !== dayKey(eaten);
  const kcal = totals(meal.meal_items).kcal;

  const save = async () => {
    setSaving(true);
    try {
      const [y, m, d] = day.split("-").map(Number);
      const at = new Date(eaten);
      at.setFullYear(y, m - 1, d);
      const now = new Date();
      const eatenAt = at > now ? now : at; // moved to today, later than now
      await adjustMeal(meal, { scale, mealType: type, eatenAt: eatenAt.toISOString() });
      feedback("pop");
      const moved = day !== dayKey(eaten);
      onSaved(
        moved
          ? `Moved to ${eatenAt.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}`
          : "Meal updated",
        eatenAt,
      );
    } catch (e) {
      snackError(e instanceof Error ? e.message : "Couldn't update this meal.");
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 rounded-2xl bg-surface-2 p-3">
      <fieldset>
        <legend className="mb-1.5 text-xs font-semibold text-muted">Portion</legend>
        <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Portion">
          {PORTIONS.map((p) => (
            <button
              key={p.scale}
              type="button"
              role="radio"
              aria-checked={scale === p.scale}
              onClick={() => setScale(p.scale)}
              className={`min-h-11 rounded-xl text-sm font-semibold ${scale === p.scale ? "bg-[var(--brand)] text-[var(--brand-ink)]" : "bg-background"}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-xs font-semibold text-muted">Meal</legend>
        <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Meal">
          {TYPES.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={type === t}
              onClick={() => setType(t)}
              className={`min-h-11 rounded-xl text-sm font-semibold capitalize ${type === t ? "bg-[var(--brand)] text-[var(--brand-ink)]" : "bg-background"}`}
            >
              {t}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="flex min-h-11 items-center justify-between gap-3">
        <span className="text-xs font-semibold text-muted">Day</span>
        <input
          type="date"
          value={day}
          max={dayKey(new Date())}
          onChange={(e) => e.target.value && setDay(e.target.value)}
          className="min-h-11 rounded-xl bg-background px-3 text-sm font-semibold"
        />
      </label>
      {changed && (
        <button type="button" onClick={() => void save()} disabled={saving} className="btn-primary min-h-12 w-full">
          {saving
            ? "Saving…"
            : scale !== 1
              ? `Save · ${Math.round(kcal * scale).toLocaleString()} kcal`
              : "Save changes"}
        </button>
      )}
    </div>
  );
}
