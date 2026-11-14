"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Sheet from "@/components/ui/Sheet";
import Grocery from "@/components/Grocery";
import { addGrocery, addPlanned, getPlannedRange, replaceWeekPlan, type PlannedMeal } from "@/lib/plan";
import { getGoals, getSavedMeals, type SavedMeal } from "@/lib/data";
import { apiHeaders } from "@/lib/api";
import { snackError } from "@/lib/snackbar";

const dateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const plusDays = (n: number) => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return dateKey(d);
};
const types = ["breakfast", "lunch", "dinner", "snack"] as const;
export default function Planner({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<"plan" | "grocery">("plan");
  const [day, setDay] = useState(plusDays(1));
  const [mealType, setMealType] = useState<(typeof types)[number]>("lunch");
  const [saved, setSaved] = useState<SavedMeal[]>([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [savedError, setSavedError] = useState("");
  const [plans, setPlans] = useState<PlannedMeal[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [preferences, setPreferences] = useState("");
  const dayOptions = useMemo(() => Array.from({ length: 7 }, (_, i) => plusDays(i + 1)), []);
  const loadPlans = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setPlans(await getPlannedRange(dayOptions[0], dayOptions[6]));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load meal plans.");
    } finally {
      setLoading(false);
    }
  }, [dayOptions]);
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      void loadPlans();
      setSavedLoading(true);
      setSavedError("");
      void getSavedMeals()
        .then(setSaved)
        .catch((e) => setSavedError(e instanceof Error ? e.message : "Could not load saved meals."))
        .finally(() => setSavedLoading(false));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, loadPlans]);
  const save = async (meal: SavedMeal) => {
    setBusy(true);
    try {
      await addPlanned(day, mealType, meal.name, meal.items);
      await loadPlans();
    } catch (e) {
      snackError(e instanceof Error ? e.message : "Could not add planned meal.");
    } finally {
      setBusy(false);
    }
  };
  const generate = async () => {
    if (plans.length && !window.confirm("Replace existing plans for the next 7 days?")) return;
    setBusy(true);
    try {
      const goals = await getGoals();
      const response = await fetch("/api/plan", {
        method: "POST",
        headers: await apiHeaders(),
        body: JSON.stringify({
          days: 7,
          start: dayOptions[0],
          goals: {
            kcal: goals.goal_kcal,
            protein_g: goals.goal_protein_g,
            carbs_g: goals.goal_carbs_g,
            fat_g: goals.goal_fat_g,
          },
          saved: saved.slice(0, 30).map((m) => ({
            name: m.name,
            kcal: m.items.reduce((s, i) => s + i.kcal, 0),
            protein_g: m.items.reduce((s, i) => s + i.protein_g, 0),
          })),
          preferences: preferences.slice(0, 200),
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not generate plan.");
      const mapped = body.days.flatMap(
        (d: {
          day: string;
          meals: {
            meal_type: PlannedMeal["meal_type"];
            title: string;
            items: Omit<PlannedMeal["items"][number], "confidence" | "source">[];
          }[];
        }) =>
          d.meals.map((m) => ({
            day: d.day,
            meal_type: m.meal_type,
            title: m.title,
            items: m.items.map((i) => ({ ...i, confidence: null, source: "manual" as const })),
          })),
      );
      await replaceWeekPlan(dayOptions, mapped);
      if (body.grocery?.length) await addGrocery(body.grocery);
      await loadPlans();
      setTab("plan");
    } catch (e) {
      snackError(e instanceof Error ? e.message : "Could not generate week plan.");
    } finally {
      setBusy(false);
    }
  };
  const daysGrouped = dayOptions.map((date) => ({ date, meals: plans.filter((p) => p.day === date) }));
  return (
    <Sheet open={open} onClose={onClose} title="Planner">
      <div className="mb-4 flex rounded-full bg-surface-2 p-1">
        <button
          className={`flex-1 rounded-full py-2 text-sm font-semibold ${tab === "plan" ? "bg-background shadow" : "text-muted"}`}
          onClick={() => setTab("plan")}
        >
          Plan
        </button>
        <button
          className={`flex-1 rounded-full py-2 text-sm font-semibold ${tab === "grocery" ? "bg-background shadow" : "text-muted"}`}
          onClick={() => setTab("grocery")}
        >
          Grocery
        </button>
      </div>
      {tab === "grocery" ? (
        <Grocery />
      ) : (
        <div className="space-y-5">
          <section className="card space-y-3">
            <h3 className="font-bold">Add a saved meal</h3>
            <div className="grid grid-cols-2 gap-2">
              <select
                className="rounded-2xl bg-surface-2 p-3"
                value={day}
                onChange={(e) => setDay(e.target.value)}
                aria-label="Plan day"
              >
                {dayOptions.map((d) => (
                  <option key={d} value={d}>
                    {new Date(`${d}T12:00:00`).toLocaleDateString(undefined, {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    })}
                  </option>
                ))}
              </select>
              <select
                className="rounded-2xl bg-surface-2 p-3 capitalize"
                value={mealType}
                onChange={(e) => setMealType(e.target.value as typeof mealType)}
                aria-label="Meal type"
              >
                {types.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </div>
            {savedLoading ? (
              <p className="text-sm text-muted">Loading saved meals…</p>
            ) : savedError ? (
              <p className="text-sm text-muted">
                {savedError}{" "}
                <button
                  className="underline"
                  onClick={() => {
                    setSavedLoading(true);
                    setSavedError("");
                    void getSavedMeals()
                      .then(setSaved)
                      .catch((e) =>
                        setSavedError(e instanceof Error ? e.message : "Could not load saved meals."),
                      )
                      .finally(() => setSavedLoading(false));
                  }}
                >
                  Retry
                </button>
              </p>
            ) : saved.length ? (
              <div className="space-y-2">
                {saved.map((m) => (
                  <button
                    key={m.id}
                    className="flex w-full items-center justify-between rounded-2xl bg-surface-2 p-3 text-left"
                    disabled={busy}
                    onClick={() => void save(m)}
                  >
                    <span>{m.name}</span>
                    <span className="text-xs text-muted">+ Add</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted">No saved meals yet.</p>
            )}
          </section>
          <section className="card space-y-3">
            <h3 className="font-bold">Build a week plan</h3>
            <input
              className="w-full rounded-2xl bg-surface-2 px-4 py-3"
              maxLength={200}
              value={preferences}
              onChange={(e) => setPreferences(e.target.value)}
              placeholder="Preferences (optional)"
              aria-label="Food preferences"
            />
            <button className="btn-primary w-full" disabled={busy} onClick={() => void generate()}>
              {busy ? "Planning…" : "Generate 7 days"}
            </button>
          </section>
          <section>
            <h3 className="mb-3 font-bold">Next 7 days</h3>
            {loading ? (
              <p className="text-sm text-muted">Loading plans…</p>
            ) : error ? (
              <p className="text-sm text-muted">
                {error}{" "}
                <button className="underline" onClick={() => void loadPlans()}>
                  Retry
                </button>
              </p>
            ) : !plans.length ? (
              <p className="text-sm text-muted">No meals planned yet.</p>
            ) : (
              <div className="space-y-3">
                {daysGrouped
                  .filter((d) => d.meals.length)
                  .map(({ date, meals }) => (
                    <div key={date} className="card">
                      <h4 className="mb-2 font-bold">
                        {new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
                          weekday: "long",
                          month: "short",
                          day: "numeric",
                        })}
                      </h4>
                      {meals.map((p) => (
                        <p key={p.id} className="text-sm">
                          <span className="text-muted capitalize">{p.meal_type} · </span>
                          {p.title}
                        </p>
                      ))}
                    </div>
                  ))}
              </div>
            )}
          </section>
        </div>
      )}
    </Sheet>
  );
}
