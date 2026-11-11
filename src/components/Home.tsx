"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { compressImage } from "@/lib/image";
import { totals } from "@/lib/nutrition";
import Review from "./Review";

type Item = { name: string; kcal: number; protein_g: number; carbs_g: number; fat_g: number; fiber_g: number; sugar_g: number; sodium_mg: number };
type Meal = { id: string; eaten_at: string; meal_type: string; note: string | null; meal_items: Item[] };
type Goals = { goal_kcal: number; goal_protein_g: number; goal_carbs_g: number; goal_fat_g: number };

const DEFAULT_GOALS: Goals = { goal_kcal: 2000, goal_protein_g: 120, goal_carbs_g: 220, goal_fat_g: 65 };

export default function Home() {
  const [meals, setMeals] = useState<Meal[]>([]);
  const [goals, setGoals] = useState<Goals>(DEFAULT_GOALS);
  const [review, setReview] = useState<{ photo: Blob | null } | null>(null);
  const [error, setError] = useState("");
  const [celebrate, setCelebrate] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const [m, p] = await Promise.all([
      supabase
        .from("meals")
        .select("id, eaten_at, meal_type, note, meal_items(name, kcal, protein_g, carbs_g, fat_g, fiber_g, sugar_g, sodium_mg)")
        .gte("eaten_at", start.toISOString())
        .order("eaten_at", { ascending: false }),
      supabase.from("profiles").select("goal_kcal, goal_protein_g, goal_carbs_g, goal_fat_g").maybeSingle(),
    ]);
    if (m.error) setError(m.error.message);
    else setMeals(m.data as Meal[]);
    if (p.data) setGoals(p.data);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
    void load();
  }, [load]);

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      setReview({ photo: await compressImage(file) });
    } catch {
      setError("Could not read that photo. Try another.");
    }
  }

  if (review) {
    return (
      <Review
        photo={review.photo}
        onClose={(saved) => {
          setReview(null);
          if (saved) {
            setCelebrate(true);
            setTimeout(() => setCelebrate(false), 1800);
            void load();
          }
        }}
      />
    );
  }

  const day = totals(meals.flatMap((m) => m.meal_items));
  const left = goals.goal_kcal - day.kcal;

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 pb-36 pt-6">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-sm text-muted">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}</p>
          <h1 className="text-2xl font-black tracking-tight">Today</h1>
        </div>
        <button onClick={() => supabase.auth.signOut()} className="btn-ghost text-sm">Sign out</button>
      </header>

      <section className="card flex flex-col items-center gap-5 p-6" aria-label="Daily progress">
        <Ring value={day.kcal} goal={goals.goal_kcal} pop={celebrate}>
          <div className="text-4xl font-black tabular-nums">{Math.round(Math.abs(left))}</div>
          <div className="text-sm text-muted">{left >= 0 ? "kcal left" : "kcal over"}</div>
        </Ring>
        <div className="grid w-full grid-cols-3 gap-4">
          <Bar label="Protein" value={day.protein_g} goal={goals.goal_protein_g} color="var(--protein)" />
          <Bar label="Carbs" value={day.carbs_g} goal={goals.goal_carbs_g} color="var(--carbs)" />
          <Bar label="Fat" value={day.fat_g} goal={goals.goal_fat_g} color="var(--fat)" />
        </div>
        <p className="text-xs text-muted tabular-nums">
          Fiber {Math.round(day.fiber_g)} g · Sugar {Math.round(day.sugar_g)} g · Sodium {Math.round(day.sodium_mg)} mg
        </p>
      </section>

      {error && <p role="alert" className="text-center text-sm text-danger">{error}</p>}

      <section className="flex flex-col gap-3" aria-label="Meals today">
        {meals.length === 0 ? (
          <p className="card p-6 text-center text-muted">Nothing logged yet. Snap your first bite 📸</p>
        ) : (
          meals.map((m) => {
            const mt = totals(m.meal_items);
            return (
              <article key={m.id} className="card flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="text-xs uppercase tracking-wide text-muted">
                    {m.meal_type} · {new Date(m.eaten_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                  </p>
                  <p className="truncate font-semibold">{m.note || m.meal_items.map((i) => i.name).join(", ")}</p>
                  <p className="text-xs text-muted tabular-nums">
                    P {Math.round(mt.protein_g)} · C {Math.round(mt.carbs_g)} · F {Math.round(mt.fat_g)}
                  </p>
                </div>
                <p className="shrink-0 text-lg font-black text-brand tabular-nums">{Math.round(mt.kcal)}</p>
              </article>
            );
          })
        )}
      </section>

      <div className="fixed inset-x-0 bottom-0 flex items-center justify-center gap-3 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <button onClick={() => setReview({ photo: null })} className="btn-secondary h-14 rounded-full px-5 shadow-lg">
          ✍️ Type it
        </button>
        <button onClick={() => fileRef.current?.click()} className="btn-primary h-16 rounded-full px-8 text-lg shadow-xl">
          📸 Snap meal
        </button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={onPhoto} className="hidden" aria-hidden tabIndex={-1} />
      </div>
    </main>
  );
}

function Ring({ value, goal, pop, children }: { value: number; goal: number; pop: boolean; children: React.ReactNode }) {
  const r = 70;
  const c = 2 * Math.PI * r;
  const pct = Math.min(1, value / Math.max(1, goal));
  const over = value > goal;
  return (
    <div className={`relative h-48 w-48 ${pop ? "ring-pop" : ""}`} role="img" aria-label={`${Math.round(value)} of ${goal} kcal`}>
      <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90">
        <circle cx="80" cy="80" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="14" />
        <circle
          cx="80"
          cy="80"
          r={r}
          fill="none"
          stroke={over ? "var(--fat)" : "var(--brand)"}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition: "stroke-dashoffset 900ms cubic-bezier(.2,.8,.2,1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

function Bar({ label, value, goal, color }: { label: string; value: number; goal: number; color: string }) {
  const pct = Math.min(100, (value / Math.max(1, goal)) * 100);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-xs">
        <span className="font-semibold">{label}</span>
        <span className="text-muted tabular-nums">{Math.round(value)}/{goal}g</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color, transition: "width 700ms ease" }} />
      </div>
    </div>
  );
}
