"use client";

import { useEffect, useRef, useState } from "react";
import { addWater, DEFAULT_WATER_GOAL, getWater, updateWaterGoal } from "@/lib/data";
import { feedback } from "@/lib/feedback";
import { useSnackError } from "@/lib/snackbar";
import { useCountUp } from "@/components/ui/CountUp";
import Icon from "@/components/ui/Icon";
import Sheet from "@/components/ui/Sheet";

const GLASS = 250; // ml per tap
const GOALS = [1500, 2000, 2500, 3000, 3500, 4000];

// Missing table or column: the water migration has not been run yet.
const needsSetup = (e: unknown) =>
  typeof e === "object" &&
  e !== null &&
  ["42P01", "42703", "PGRST205", "PGRST204"].includes(String((e as { code?: string }).code));

// Water drunk on one local day (YYYY-MM-DD): tap to add a glass.
export default function WaterCard({ day }: { day: string }) {
  const [ml, setMl] = useState(0);
  const [goal, setGoal] = useState(DEFAULT_WATER_GOAL);
  const [loaded, setLoaded] = useState(false);
  const [setup, setSetup] = useState(false);
  const [editGoal, setEditGoal] = useState(false);
  const [error, setError] = useState("");
  useSnackError(error);
  // Only the newest request may set the total, so slow replies to earlier taps
  // never overwrite a later one.
  const latest = useRef(0);
  const shown = useCountUp(ml, 500);

  useEffect(() => {
    let live = true;
    getWater(day)
      .then((w) => {
        if (!live) return;
        setMl(w.ml);
        setGoal(w.goal);
      })
      .catch((e) => live && (needsSetup(e) ? setSetup(true) : setError("Couldn't load water.")))
      .finally(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, [day]);

  const change = async (delta: number) => {
    const before = ml;
    const next = Math.max(0, before + delta);
    if (next === before) return;
    const id = ++latest.current;
    setMl(next);
    setError("");
    if (delta > 0 && before < goal && next >= goal) feedback("success", [10, 40, 10]);
    else feedback(delta > 0 ? "pop" : "tap", 8);
    try {
      const total = await addWater(day, delta);
      if (id === latest.current) setMl(total);
    } catch (e) {
      if (id === latest.current) setMl(before);
      if (needsSetup(e)) setSetup(true);
      else setError("Couldn't save water. Try again.");
    }
  };

  const saveGoal = async (value: number) => {
    const before = goal;
    setGoal(value);
    setEditGoal(false);
    feedback("toggle", 8);
    try {
      await updateWaterGoal(value);
    } catch (e) {
      setGoal(before);
      setError(e instanceof Error ? e.message : "Couldn't save your water goal.");
    }
  };

  const pct = Math.min(1, shown / goal);
  const glasses = Math.min(16, Math.ceil(goal / GLASS));
  const full = Math.floor(ml / GLASS);

  if (setup)
    return (
      <section className="card flex w-full items-center gap-3 p-4" aria-label="Water">
        <Icon name="water" size={24} className="shrink-0 text-[var(--water)]" />
        <p className="text-sm text-muted">
          Water log needs a database update. Run <b>supabase/migrations/003_water.sql</b> in Supabase.
        </p>
      </section>
    );

  return (
    <section className="card w-full p-4" aria-label="Water" aria-busy={!loaded}>
      <div className="flex items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-[var(--water)]/15 text-[var(--water)]">
          <Icon name="water" size={20} filled />
        </span>
        <h2 className="flex-1 font-bold">Water</h2>
        <button
          type="button"
          onClick={() => setEditGoal(true)}
          className="min-h-9 rounded-full px-2 text-sm font-semibold text-muted"
          aria-label={`Water goal ${goal.toLocaleString()} ml. Change`}
        >
          Goal {(goal / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} L
        </button>
      </div>

      <p className="mt-3 tabular-nums" aria-live="polite">
        <span className="text-3xl font-black">{Math.round(shown).toLocaleString()}</span>
        <span className="text-sm font-semibold text-muted"> / {goal.toLocaleString()} ml</span>
      </p>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-2">
        <div
          className="h-full rounded-full bg-[var(--water)] transition-[width] duration-300"
          style={{ width: `${pct * 100}%` }}
        />
      </div>

      <div className="mt-3 flex flex-wrap gap-1" aria-hidden>
        {Array.from({ length: glasses }, (_, i) => (
          <Icon
            key={i}
            name="water"
            size={18}
            filled={i < full}
            className={i < full ? "text-[var(--water)]" : "text-muted/40"}
          />
        ))}
      </div>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => change(-GLASS)}
          disabled={!loaded || ml === 0}
          className="btn-secondary inline-flex min-h-11 items-center justify-center px-4 disabled:opacity-40"
          aria-label={`Remove ${GLASS} ml`}
        >
          <Icon name="minus" size={18} />
        </button>
        <button
          type="button"
          onClick={() => change(GLASS)}
          disabled={!loaded}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--water)] px-4 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-40"
        >
          <Icon name="plus" size={18} />
          Glass · {GLASS} ml
        </button>
        <button
          type="button"
          onClick={() => change(500)}
          disabled={!loaded}
          className="btn-secondary inline-flex min-h-11 items-center justify-center px-4 text-sm disabled:opacity-40"
        >
          +500
        </button>
      </div>

      <Sheet open={editGoal} onClose={() => setEditGoal(false)} title="Daily water goal">
        <div className="grid grid-cols-3 gap-2 pb-2">
          {GOALS.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => saveGoal(g)}
              aria-pressed={g === goal}
              className={`min-h-12 rounded-2xl text-sm font-bold ${
                g === goal ? "bg-[var(--water)] text-white" : "bg-surface-2"
              }`}
            >
              {(g / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} L
            </button>
          ))}
        </div>
      </Sheet>
    </section>
  );
}
