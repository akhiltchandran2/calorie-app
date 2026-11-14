"use client";

import { useEffect, useState } from "react";
import type { Goals } from "@/lib/data";
import { getWeekSummary, type WeekSummary } from "@/lib/insights";

export default function WeeklySummary({ goals }: { goals: Goals }) {
  const [weekStart] = useState(() => {
    const monday = new Date();
    monday.setHours(0, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - 7);
    return monday;
  });
  const [summary, setSummary] = useState<WeekSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const weekKey = `weekly-summary-dismissed-${weekStart.toLocaleDateString("en-CA")}`;

  useEffect(() => {
    if (new Date().getDay() > 3) return;
    let live = true;
    Promise.resolve().then(() => {
      try {
        if (live) setDismissed(localStorage.getItem(weekKey) === "true");
      } catch {
        // Storage can be disabled; keep the summary available.
      }
    });
    getWeekSummary(weekStart, goals)
      .then((result) => live && setSummary(result))
      .catch(() => live && setError(true))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [goals, weekKey, weekStart]);

  if (new Date().getDay() > 3 || dismissed) return null;
  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(weekKey, "true");
    } catch {
      // Dismiss for this visit even if storage is unavailable.
    }
  };
  if (loading)
    return (
      <section className="card w-full p-4 text-sm text-muted" aria-busy="true">
        Loading your weekly summary…
      </section>
    );
  if (error || !summary)
    return (
      <section className="card w-full p-4 text-sm text-muted">Couldn’t load your weekly summary.</section>
    );
  const headline = summary.daysLogged
    ? `You logged ${summary.daysLogged} ${summary.daysLogged === 1 ? "day" : "days"} last week.`
    : "Last week is ready for a fresh start.";
  return (
    <section className="card w-full space-y-3 p-4" aria-label="Weekly summary">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-extrabold">Monday summary</h2>
          <p className="mt-1 text-sm">{headline}</p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss weekly summary"
          className="min-h-11 px-2 text-sm text-muted"
        >
          ×
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <p className="rounded-xl bg-surface-2 p-2">
          Average calories <b>{Math.round(summary.averageKcal).toLocaleString()}</b>
        </p>
        <p className="rounded-xl bg-surface-2 p-2">
          Average protein <b>{Math.round(summary.averageProtein)} g</b>
        </p>
        <p className="rounded-xl bg-surface-2 p-2">
          Calories within 10% <b>{summary.kcalGoalDays} days</b>
        </p>
        <p className="rounded-xl bg-surface-2 p-2">
          Protein goal <b>{summary.proteinGoalDays} days</b>
        </p>
      </div>
      {summary.trendWeightChange !== null && (
        <p className="text-xs text-muted">
          Trend weight change: {summary.trendWeightChange > 0 ? "+" : ""}
          {summary.trendWeightChange.toFixed(1)} kg
        </p>
      )}
      {summary.averageWater !== null && (
        <p className="text-xs text-muted">
          Average water: {Math.round(summary.averageWater).toLocaleString()} ml
        </p>
      )}
    </section>
  );
}
