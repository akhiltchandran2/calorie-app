"use client";

import { useEffect, useState } from "react";
import { getDayTotals } from "@/lib/data";
import { getTopFoods, type TopFood } from "@/lib/insights";

type Metric = "kcal" | "protein_g" | "sodium_mg";
const tabs: { key: Metric; label: string; unit: string }[] = [
  { key: "kcal", label: "Calories", unit: "kcal" },
  { key: "protein_g", label: "Protein", unit: "g protein" },
  { key: "sodium_mg", label: "Sodium", unit: "mg sodium" },
];

export default function TopFoods() {
  const [foods, setFoods] = useState<TopFood[]>([]);
  const [enoughDays, setEnoughDays] = useState(false);
  const [metric, setMetric] = useState<Metric>("kcal");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - 14);
    Promise.all([getTopFoods(), getDayTotals(start, end)])
      .then(([rows, days]) => {
        if (!live) return;
        setFoods(rows);
        setEnoughDays(days.filter((day) => day.meals > 0).length >= 3);
      })
      .catch(() => live && setError(true))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, []);

  const tab = tabs.find((item) => item.key === metric)!;
  const rows = [...foods].sort((a, b) => b[metric] - a[metric]).slice(0, 5);
  return (
    <section className="card w-full space-y-3 p-4" aria-label="Top foods" aria-busy={loading}>
      <div>
        <h2 className="font-extrabold">Top foods</h2>
        <p className="text-xs text-muted">By total over the last 14 days</p>
      </div>
      <div className="flex gap-1 rounded-full bg-surface-2 p-1" role="tablist" aria-label="Rank foods by">
        {tabs.map((item) => (
          <button
            type="button"
            key={item.key}
            role="tab"
            aria-selected={metric === item.key}
            onClick={() => setMetric(item.key)}
            className={`min-h-9 flex-1 rounded-full px-2 text-xs font-semibold ${metric === item.key ? "bg-[var(--brand)] text-[var(--brand-ink)]" : "text-muted"}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {loading ? (
        <p className="text-sm text-muted">Loading foods…</p>
      ) : error ? (
        <p className="text-sm text-muted">Couldn’t load your foods. Try again later.</p>
      ) : !enoughDays ? (
        <p className="text-sm text-muted">Log meals on at least 3 days to see your top foods.</p>
      ) : rows.length ? (
        <ol className="space-y-2">
          {rows.map((food) => (
            <li
              key={food.name.toLocaleLowerCase()}
              className="flex items-center justify-between rounded-xl bg-surface-2 p-2 text-sm"
            >
              <span className="min-w-0 truncate font-semibold">{food.name}</span>
              <span className="shrink-0 pl-3 text-right tabular-nums">
                {Math.round(food[metric]).toLocaleString()} {tab.unit}
                <span className="block text-xs text-muted">
                  {food.count} {food.count === 1 ? "entry" : "entries"}
                </span>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted">No foods logged in this period.</p>
      )}
    </section>
  );
}
