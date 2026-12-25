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
// hideLabel: inside a sheet that is already titled Water.
export default function WaterCard({ day, hideLabel = false }: { day: string; hideLabel?: boolean }) {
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
  const status = ml <= 0 ? "" : ml >= goal ? "Goal reached" : ml >= goal / 2 ? "On track" : "Keep going";
  const pill = "rounded-full bg-black/10 px-2.5 py-0.5 text-xs font-semibold dark:bg-white/15";
  const soft =
    "inline-flex min-h-11 items-center justify-center rounded-full bg-black/10 px-4 text-sm font-semibold transition-transform active:scale-95 disabled:opacity-40 dark:bg-white/15";

  if (setup)
    return (
      <section className="card w-full rounded-3xl p-4" aria-label="Water">
        <p className="text-sm">Water.</p>
        <p className="mt-1 text-sm text-muted">
          Needs a database update. Run <b>supabase/migrations/003_water.sql</b> in Supabase.
        </p>
      </section>
    );

  // Same shape as the hero's macro tiles: label and status, big light number, bar.
  return (
    <section className="card mtile-1 w-full rounded-3xl p-4" aria-label="Water" aria-busy={!loaded}>
      <div className={`flex items-start ${hideLabel ? "justify-end" : "justify-between"}`}>
        {!hideLabel && <p className="text-sm">Water.</p>}
        {status && <span className={pill}>{status}</span>}
      </div>
      <p className="mt-3 text-4xl font-light tracking-[-0.04em] tabular-nums" aria-live="polite">
        {Math.round(shown).toLocaleString()}
        <span className="text-base tracking-normal"> / {goal.toLocaleString()} ml</span>
      </p>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/15">
        <div
          className="h-full rounded-full bg-[var(--brand)] transition-[width] [[data-style=minimal]_&]:bg-current duration-300 motion-reduce:transition-none"
          style={{ width: `${pct * 100}%` }}
        />
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-muted tabular-nums">
        <span>{Math.floor(ml / GLASS)} glasses</span>
        <button
          type="button"
          onClick={() => setEditGoal(true)}
          className="font-semibold underline-offset-2 hover:underline"
          aria-label={`Water goal ${goal.toLocaleString()} ml. Change`}
        >
          Goal {(goal / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} L
        </button>
      </div>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => change(-GLASS)}
          disabled={!loaded || ml === 0}
          className={soft}
          aria-label={`Remove ${GLASS} ml`}
        >
          <Icon name="minus" size={18} />
        </button>
        <button
          type="button"
          onClick={() => change(GLASS)}
          disabled={!loaded}
          className="btn-primary inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 text-sm disabled:opacity-40"
        >
          <Icon name="plus" size={18} />
          {GLASS} ml
        </button>
        <button type="button" onClick={() => change(500)} disabled={!loaded} className={soft}>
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
                g === goal ? "bg-[var(--brand)] text-[var(--brand-ink)]" : "bg-surface-2"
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
