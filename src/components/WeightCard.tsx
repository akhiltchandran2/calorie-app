"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { deleteWeight, getWeights, saveWeight, type Weight } from "@/lib/data";

const dateKey = (date: Date) => date.toLocaleDateString("en-CA");
const dateFromKey = (key: string) => new Date(`${key}T12:00:00`);

function getTrend(weights: Weight[], days: number) {
  const byDate = new Map(weights.map((weight) => [weight.measured_on, weight.kg]));
  const today = new Date();
  const start = new Date(today);
  start.setDate(start.getDate() - days + 1);
  const first = weights[0] ? dateFromKey(weights[0].measured_on) : start;
  const cursor = first < start ? first : start;
  let previous: number | null = null;
  let carriedRaw: number | null = null;
  const points: { date: string; raw: number | null; trend: number | null }[] = [];

  for (let day = new Date(cursor); day <= today; day.setDate(day.getDate() + 1)) {
    const date = dateKey(day);
    const raw = byDate.get(date) ?? null;
    if (raw !== null) carriedRaw = raw;
    if (carriedRaw !== null)
      previous = previous === null ? carriedRaw : previous + 0.1 * (carriedRaw - previous);
    if (day >= start) points.push({ date, raw, trend: previous });
  }
  return points;
}

export default function WeightCard() {
  const [weights, setWeights] = useState<Weight[]>([]);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      setWeights(await getWeights(180));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load weight entries.");
    }
  }, []);
  useEffect(() => {
    let active = true;
    void getWeights(180)
      .then((result) => {
        if (active) setWeights(result);
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : "Couldn't load weight entries.");
      });
    return () => {
      active = false;
    };
  }, []);

  const series = useMemo(() => getTrend(weights, 60), [weights]);
  const latestTrend = series.at(-1)?.trend ?? null;
  const change = (days: number) => {
    const current = series.at(-1)?.trend;
    const prior = series[Math.max(0, series.length - 1 - days)]?.trend;
    return current == null || prior == null ? null : current - prior;
  };
  const chart = useMemo(() => {
    const values = series.flatMap((point) => [point.raw, point.trend]).filter((n): n is number => n !== null);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const pad = Math.max((max - min) * 0.15, 0.5);
    const y = (kg: number) => 78 - ((kg - (min - pad)) / (max - min + pad * 2)) * 64;
    const x = (index: number) => (index / Math.max(1, series.length - 1)) * 300;
    return { y, x, points: series };
  }, [series]);

  const remove = async (date: string) => {
    if (!window.confirm(`Delete the ${date} weight entry?`)) return;
    setBusy(true);
    try {
      await deleteWeight(date);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete this entry.");
    } finally {
      setBusy(false);
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await saveWeight(Number(value));
      setValue("");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save your weight.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card space-y-4 p-5" aria-label="Weight trend">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Weight</h2>
          {weights.length === 0 ? (
            <p className="mt-1 text-sm text-muted">Track your trend over time</p>
          ) : (
            <p className="mt-1 text-sm text-muted">
              Latest ·{" "}
              <span className="font-semibold text-foreground">{weights.at(-1)!.kg.toFixed(1)} kg</span>
              {latestTrend !== null && ` · Trend ${latestTrend.toFixed(1)} kg`}
            </p>
          )}
        </div>
        {latestTrend !== null && (
          <div className="text-right text-xs text-muted">
            <p>
              7 days{" "}
              <b className="text-foreground">
                {change(7) === null ? "—" : `${change(7)! > 0 ? "+" : ""}${change(7)!.toFixed(1)} kg`}
              </b>
            </p>
            <p className="mt-1">
              30 days{" "}
              <b className="text-foreground">
                {change(30) === null ? "—" : `${change(30)! > 0 ? "+" : ""}${change(30)!.toFixed(1)} kg`}
              </b>
            </p>
          </div>
        )}
      </div>

      {weights.length === 0 ? (
        <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">
          Add your first weight to start tracking your trend.
        </p>
      ) : (
        <div>
          <svg
            viewBox="0 0 300 90"
            role="img"
            aria-label="Weight entries and smoothed trend for the last 60 days"
            className="h-28 w-full overflow-visible"
          >
            {chart.points.map((point, index) =>
              point.raw === null ? null : (
                <circle
                  key={point.date}
                  cx={chart.x(index)}
                  cy={chart.y(point.raw)}
                  r="3"
                  fill="currentColor"
                  opacity="0.25"
                >
                  <title>
                    {point.date}: {point.raw} kg
                  </title>
                </circle>
              ),
            )}
            <polyline
              points={chart.points
                .flatMap((point, index) =>
                  point.trend === null ? [] : [`${chart.x(index)},${chart.y(point.trend)}`],
                )
                .join(" ")}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {chart.points.map((point, index) =>
              point.raw === null ? null : (
                <circle
                  key={`tap-${point.date}`}
                  cx={chart.x(index)}
                  cy={chart.y(point.raw)}
                  r="10"
                  fill="transparent"
                  role="button"
                  tabIndex={0}
                  aria-label={`Delete weight entry for ${point.date}, ${point.raw} kg`}
                  onClick={() => void remove(point.date)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") void remove(point.date);
                  }}
                />
              ),
            )}
          </svg>
          <div className="mt-1 flex justify-between text-xs text-muted">
            <span>60 days ago</span>
            <span>Today</span>
          </div>
        </div>
      )}

      <form onSubmit={save} className="flex gap-2">
        <label className="sr-only" htmlFor="weight-entry">
          Today&apos;s weight in kilograms
        </label>
        <input
          id="weight-entry"
          className="field min-w-0 flex-1"
          type="number"
          inputMode="decimal"
          min="1"
          max="499.99"
          step="0.01"
          placeholder="Today's weight (kg)"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <button type="submit" disabled={busy || !value} className="btn-primary min-h-11 shrink-0 px-4">
          {busy ? "Saving…" : "Save"}
        </button>
      </form>
      {weights.length > 0 && (
        <ul className="divide-y divide-black/5 dark:divide-white/5">
          {[...weights]
            .reverse()
            .slice(0, 5)
            .map((weight) => (
              <li key={weight.measured_on} className="flex min-h-11 items-center justify-between text-sm">
                <span className="text-muted">
                  {dateFromKey(weight.measured_on).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                  })}
                </span>
                <span className="ml-auto mr-3 font-semibold tabular-nums">{weight.kg.toFixed(1)} kg</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void remove(weight.measured_on)}
                  className="min-h-11 min-w-11 text-sm font-semibold text-muted"
                  aria-label={`Delete ${weight.measured_on} weight entry`}
                >
                  Delete
                </button>
              </li>
            ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
