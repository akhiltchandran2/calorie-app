"use client";

import { forgetRatingGoals } from "@/lib/rating";
import { savePlan } from "@/lib/goalPlan";
import { useEffect, useMemo, useState } from "react";
import { getDayTotals, getWeights, updateGoals, type DayTotals, type Goals, type Weight } from "@/lib/data";
import {
  RATES,
  WINDOW_DAYS,
  closestRate,
  estimateExpenditure,
  scaleGoals,
  targetFor,
  type Rate,
} from "@/lib/target";
import { feedback } from "@/lib/feedback";
import { snack, snackError } from "@/lib/snackbar";
import CountUp from "@/components/ui/CountUp";

const RATE_LABEL: Record<Rate, string> = {
  [-0.5]: "Lose 0.5",
  [-0.25]: "Lose 0.25",
  0: "Maintain",
  0.25: "Gain 0.25",
};

// Me screen: estimate daily burn from logged intake and the weight trend,
// then offer a calorie target for a chosen weekly rate.
export default function SmartTarget({ goals, onGoals }: { goals: Goals; onGoals: (g: Goals) => void }) {
  const [data, setData] = useState<{ weights: Weight[]; days: DayTotals[] } | null>(null);
  const [rate, setRate] = useState<Rate | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    const end = new Date();
    end.setHours(0, 0, 0, 0); // up to the start of today
    const start = new Date(end);
    start.setDate(start.getDate() - WINDOW_DAYS);
    Promise.all([getWeights(180), getDayTotals(start, end)])
      .then(([weights, days]) => live && setData({ weights, days }))
      .catch(() => live && setData({ weights: [], days: [] }));
    return () => {
      live = false;
    };
  }, []);

  const estimate = useMemo(() => (data ? estimateExpenditure(data.weights, data.days) : null), [data]);
  if (!estimate) return null;

  if (!estimate.ready)
    return (
      <section className="card space-y-2 p-5" aria-label="Smart target">
        <h2 className="font-bold">Smart target</h2>
        <p className="text-sm text-muted">
          Learns how much you really burn from your meals and weight trend, then suggests a calorie target.{" "}
          {estimate.reason}
        </p>
        <p className="text-xs font-semibold text-muted tabular-nums">
          Last {Math.max(estimate.days, WINDOW_DAYS)} days: {estimate.weighIns} weigh-ins,{" "}
          {estimate.loggedDays} days logged.
        </p>
      </section>
    );

  const chosen = rate ?? closestRate(estimate.kcal, goals.goal_kcal);
  const target = targetFor(estimate.kcal, chosen);
  const change = target - goals.goal_kcal;
  const trend = estimate.trendChangeKg;

  const apply = async () => {
    const next = scaleGoals(goals, target);
    setBusy(true);
    try {
      await updateGoals(next);
      forgetRatingGoals(next);
      // The chosen rate is the plan: losing, maintaining or gaining.
      await savePlan(chosen < 0 ? "lose" : chosen > 0 ? "gain" : "maintain").catch(() => {});
      onGoals(next);
      feedback("success", [10, 40, 10]);
      snack(`Daily target set to ${target.toLocaleString()} kcal.`);
    } catch (e) {
      snackError(e instanceof Error ? e.message : "Couldn't update your target.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card space-y-4 p-5" aria-label="Smart target">
      <div>
        <h2 className="font-bold">Smart target</h2>
        <p className="mt-0.5 text-sm text-muted">
          From {estimate.loggedDays} logged days and your weight trend (
          {trend > 0 ? "+" : trend < 0 ? "−" : ""}
          {Math.abs(trend).toFixed(1)} kg in {estimate.days} days).
        </p>
      </div>
      <p>
        <span className="block text-sm text-muted">You burn about</span>
        <span className="text-4xl font-light tracking-[-0.04em] tabular-nums">
          <CountUp value={Math.round(estimate.kcal / 10) * 10} />
        </span>
        <span className="text-base"> kcal a day</span>
      </p>
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Weekly goal">
        {RATES.map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={chosen === r}
            onClick={() => {
              feedback("tap", 8);
              setRate(r);
            }}
            className={`flex min-h-14 flex-col items-center justify-center rounded-2xl px-1 text-center text-xs font-semibold ${
              chosen === r ? "bg-ink text-[var(--ink-fg)]" : "bg-surface-2"
            }`}
          >
            {RATE_LABEL[r]}
            {r !== 0 && <span className="font-normal opacity-70">kg/week</span>}
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm">
          Target <b className="tabular-nums">{target.toLocaleString()} kcal</b>
          <span className="block text-xs text-muted tabular-nums">
            {change === 0
              ? "Same as now"
              : `${change > 0 ? "+" : "−"}${Math.abs(change).toLocaleString()} vs now (${goals.goal_kcal.toLocaleString()})`}
          </span>
        </p>
        <button
          type="button"
          onClick={() => void apply()}
          disabled={busy || change === 0}
          className="btn-primary min-h-11 shrink-0 px-5 text-sm disabled:opacity-40"
        >
          Apply
        </button>
      </div>
      <p className="text-xs text-muted">
        Keeps your protein; carbs and fat share the rest. An estimate: days you only partly log make it read
        low.
      </p>
    </section>
  );
}
