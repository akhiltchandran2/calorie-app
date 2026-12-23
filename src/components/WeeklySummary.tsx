"use client";

import { useEffect, useState } from "react";
import type { Goals } from "@/lib/data";
import { getWeekSummary, type WeekSummary } from "@/lib/insights";
import DayRing from "@/components/ui/DayRing";
import Icon from "@/components/ui/Icon";
import { usePlan } from "@/lib/goalPlan";

// Which week to recap: on Sunday, the week ending today; Monday to
// Wednesday, last week. Other days, none.
function recapWeek(now = new Date()) {
  const weekday = now.getDay();
  if (weekday > 3) return null;
  const end = new Date(now);
  end.setHours(0, 0, 0, 0);
  if (weekday === 0)
    end.setDate(end.getDate() + 1); // through today
  else end.setDate(end.getDate() - (weekday - 1)); // through last Sunday
  return { end, thisWeek: weekday === 0 };
}

const parseDay = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export default function WeeklySummary({
  goals,
  onSelectDay,
}: {
  goals: Goals;
  onSelectDay: (date: Date) => void;
}) {
  const [week] = useState(recapWeek);
  const [summary, setSummary] = useState<WeekSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  // On a bulk, falling short of the calories is the miss, not going over.
  const { plan } = usePlan();
  const bulking = plan === "gain";
  const weekKey = week ? `weekly-summary-dismissed-${week.end.toLocaleDateString("en-CA")}` : "";

  useEffect(() => {
    if (!week) return;
    let live = true;
    Promise.resolve().then(() => {
      try {
        if (live) setDismissed(localStorage.getItem(weekKey) === "true");
      } catch {
        // Storage can be disabled; keep the summary available.
      }
    });
    getWeekSummary(week.end, goals)
      .then((result) => live && setSummary(result))
      .catch(() => live && setError(true))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [goals, weekKey, week]);

  if (!week || dismissed) return null;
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
        Loading your week…
      </section>
    );
  if (error || !summary)
    return <section className="card w-full p-4 text-sm text-muted">Couldn’t load your week.</section>;

  const frozen = new Set(summary.frozenDays);
  const headline = summary.daysLogged
    ? `Logged ${summary.daysLogged} of 7 days`
    : week.thisWeek
      ? "Nothing logged this week yet"
      : "Last week is ready for a fresh start";
  return (
    <section className="card w-full space-y-3 p-4" aria-label="Week recap">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-extrabold">{week.thisWeek ? "Your week" : "Last week"}</h2>
          <p className="mt-1 text-sm">{headline}</p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss week recap"
          className="grid min-h-11 min-w-11 place-items-center text-muted"
        >
          <Icon name="close" size={18} />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {summary.days.map((day) => {
          const date = parseDay(day.date);
          const over = !bulking && day.kcal > goals.goal_kcal * 1.05;
          const label = date.toLocaleDateString(undefined, { weekday: "long" });
          const state = day.meals
            ? `${Math.round(day.kcal).toLocaleString()} kcal${over ? ", over budget" : ""}`
            : frozen.has(day.date)
              ? "missed, frozen"
              : "nothing logged";
          return (
            <button
              key={day.date}
              type="button"
              onClick={() => onSelectDay(date)}
              aria-label={`${label}, ${state}`}
              className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-xs text-muted active:bg-surface-2"
            >
              {date.toLocaleDateString(undefined, { weekday: "narrow" })}
              <span className={over ? "text-danger" : "text-brand"}>
                {frozen.has(day.date) ? (
                  <Icon name="snowflake" size={14} className="text-muted" />
                ) : (
                  <DayRing pct={Math.min(1, day.kcal / goals.goal_kcal)} over={over} />
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-2 text-sm">
        <p className="rounded-xl bg-surface-2 p-2">
          Average calories <b>{Math.round(summary.averageKcal).toLocaleString()}</b>
        </p>
        <p className="rounded-xl bg-surface-2 p-2">
          Average protein <b>{Math.round(summary.averageProtein)} g</b>
        </p>
        {bulking ? (
          (() => {
            const short = summary.days.filter(
              (day) => day.meals > 0 && day.kcal < goals.goal_kcal * 0.9,
            ).length;
            return (
              <p className="rounded-xl bg-surface-2 p-2">
                Under target{" "}
                <b className={short ? "text-danger" : undefined}>
                  {short} {short === 1 ? "day" : "days"}
                </b>
              </p>
            );
          })()
        ) : (
          <p className="rounded-xl bg-surface-2 p-2">
            Over budget{" "}
            <b className={summary.overDays ? "text-danger" : undefined}>
              {summary.overDays} {summary.overDays === 1 ? "day" : "days"}
            </b>
          </p>
        )}
        <p className="rounded-xl bg-surface-2 p-2">
          Protein goal{" "}
          <b>
            {summary.proteinGoalDays} {summary.proteinGoalDays === 1 ? "day" : "days"}
          </b>
        </p>
      </div>
      {summary.frozenDays.length > 0 && (
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <Icon name="snowflake" size={14} />
          {summary.frozenDays.length} missed {summary.frozenDays.length === 1 ? "day was" : "days were"}{" "}
          frozen, so your streak kept going
        </p>
      )}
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
