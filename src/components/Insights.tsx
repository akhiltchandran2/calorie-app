"use client";

import { apiHeaders } from "@/lib/api";
import { useState } from "react";
import type { DayTotals, Goals } from "@/lib/data";
import { useSnackError } from "@/lib/snackbar";
import TopFoods from "@/components/TopFoods";
import Patterns from "@/components/Patterns";

const FIBER_AIM = 30; // g a day
const SODIUM_LIMIT = 2000; // mg a day

export default function Insights({ days, goals }: { days: DayTotals[]; goals: Goals }) {
  const recent = days.slice(-7),
    previous = days.slice(-14, -7);
  const logged = recent.filter((d) => d.meals > 0);
  const avg = (
    rows: DayTotals[],
    key: "kcal" | "protein_g" | "carbs_g" | "fat_g" | "fiber_g" | "sodium_mg",
  ) => (rows.length ? rows.reduce((sum, d) => sum + d[key], 0) / rows.length : 0);
  const kcal = avg(logged, "kcal"),
    before = avg(
      previous.filter((d) => d.meals > 0),
      "kcal",
    );
  const trend = before ? Math.round(((kcal - before) / before) * 100) : 0;
  const [tip, setTip] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useSnackError(error);
  if (logged.length < 2) return null;
  const getTip = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/insights", {
        method: "POST",
        headers: await apiHeaders(),
        body: JSON.stringify({
          loggedDays: logged.length,
          averages: {
            kcal,
            protein_g: avg(logged, "protein_g"),
            carbs_g: avg(logged, "carbs_g"),
            fat_g: avg(logged, "fat_g"),
            fiber_g: avg(logged, "fiber_g"),
            sodium_mg: avg(logged, "sodium_mg"),
          },
          goals: {
            kcal: goals.goal_kcal,
            protein_g: goals.goal_protein_g,
            carbs_g: goals.goal_carbs_g,
            fat_g: goals.goal_fat_g,
          },
          proteinGoalDays: logged.filter((d) => d.protein_g >= goals.goal_protein_g).length,
          kcalTrendPercent: trend,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Couldn't get a tip.");
      setTip(result.tip);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't get a tip.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="w-full space-y-3">
      <section className="card w-full space-y-3 p-4" aria-label="Weekly insights">
        <div>
          <h2 className="font-extrabold">Your week</h2>
          <p className="text-xs text-muted">Averages over {logged.length} logged days</p>
        </div>
        <dl className="grid grid-cols-2 gap-2">
          {(
            [
              ["Calories", "kcal", goals.goal_kcal, "kcal", "of"],
              ["Protein", "protein_g", goals.goal_protein_g, "g", "of"],
              ["Carbs", "carbs_g", goals.goal_carbs_g, "g", "of"],
              ["Fat", "fat_g", goals.goal_fat_g, "g", "of"],
              // No user goals for these: compare with common guidance (ICMR-NIN fibre, WHO sodium).
              ["Fibre", "fiber_g", FIBER_AIM, "g", "aim"],
              ["Sodium", "sodium_mg", SODIUM_LIMIT, "mg", "under"],
            ] as const
          ).map(([label, key, target, unit, relation]) => {
            const value = Math.round(avg(logged, key));
            // Flag only the clear misses: sodium over its limit, fibre well under its aim.
            const off =
              (key === "sodium_mg" && value > target) || (key === "fiber_g" && value < target * 0.7);
            return (
              <div key={key} className="rounded-xl bg-surface-2 px-3 py-2">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="mt-0.5 tabular-nums">
                  <span className={`text-base font-semibold ${off ? "text-danger" : ""}`}>
                    {value.toLocaleString()}
                  </span>
                  <span className="text-xs text-muted">
                    {" "}
                    {unit} · {relation} {target.toLocaleString()}
                    {relation === "aim" ? "+" : ""}
                  </span>
                </dd>
              </div>
            );
          })}
        </dl>
        <ul className="space-y-1 text-sm">
          <li>
            <span className="text-muted">Protein goal met:</span>{" "}
            <b>
              {logged.filter((d) => d.protein_g >= goals.goal_protein_g).length} of {logged.length} days
            </b>
          </li>
          <li>
            <span className="text-muted">Calories:</span>{" "}
            <b>
              {before
                ? trend === 0
                  ? "steady vs last week"
                  : `${trend > 0 ? "up" : "down"} ${Math.abs(trend)}% vs last week`
                : "trend shows next week"}
            </b>
          </li>
        </ul>
        <button className="btn-secondary min-h-11 w-full" onClick={() => void getTip()} disabled={busy}>
          {busy ? "Thinking…" : "Get AI tip"}
        </button>
        {tip && <p className="rounded-xl bg-surface-2 p-3 text-sm">{tip}</p>}
      </section>
      <Patterns goal={goals.goal_kcal} />
      <TopFoods />
    </div>
  );
}
