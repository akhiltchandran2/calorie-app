"use client";

import type { DayKcal } from "@/lib/data";

// Monday to Sunday calories against the daily budget. Days over by more than
// 5% show in the danger colour; days still to come are empty outlines.
export default function WeekChart({
  week,
  goal,
  selected,
  today,
  onSelect,
}: {
  week: DayKcal[];
  goal: number;
  selected: string;
  today: string;
  onSelect: (date: string) => void;
}) {
  if (week.length !== 7) return null;
  const top = Math.max(goal * 1.25, ...week.map((d) => d.kcal));
  const logged = week.filter((d) => d.kcal > 0 && d.date <= today);
  const average = logged.length ? logged.reduce((n, d) => n + d.kcal, 0) / logged.length : 0;
  const onBudget = logged.filter((d) => d.kcal <= goal * 1.05).length;
  const goalLine = 100 - (goal / top) * 100;
  return (
    <section className="card w-full p-4" aria-label="This week">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-extrabold">This week</h2>
        <p className="text-xs text-muted tabular-nums">
          {logged.length
            ? `Avg ${Math.round(average).toLocaleString()} kcal · ${onBudget}/${logged.length} on budget`
            : "Nothing logged yet"}
        </p>
      </div>
      <div className="relative mt-4 h-28">
        <div
          className="absolute inset-x-0 border-t border-dashed border-current opacity-25"
          style={{ top: `${goalLine}%` }}
          aria-hidden
        />
        <div className="relative flex h-full items-end gap-2">
          {week.map((d) => {
            const future = d.date > today;
            const over = d.kcal > goal * 1.05;
            const height = future || !d.kcal ? 0 : Math.max(4, (d.kcal / top) * 100);
            const isSelected = d.date === selected;
            const [y, m, day] = d.date.split("-").map(Number);
            const label = new Date(y, m - 1, day).toLocaleDateString(undefined, { weekday: "long" });
            return (
              <button
                key={d.date}
                type="button"
                disabled={future}
                onClick={() => onSelect(d.date)}
                aria-label={`${label}: ${future ? "upcoming" : `${Math.round(d.kcal)} kcal`}`}
                aria-pressed={isSelected}
                className="flex h-full flex-1 flex-col justify-end rounded-lg disabled:cursor-default"
              >
                <span
                  className={`block w-full rounded-lg transition-[height] duration-500 ${
                    future || !d.kcal ? "h-1 bg-surface-2" : over ? "bg-danger" : "bg-brand"
                  } ${isSelected ? "" : "opacity-55"}`}
                  style={height ? { height: `${height}%` } : undefined}
                />
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-2 flex gap-2 text-center text-[11px] font-semibold text-muted">
        {week.map((d) => {
          const [y, m, day] = d.date.split("-").map(Number);
          return (
            <span key={d.date} className={`flex-1 ${d.date === selected ? "text-foreground" : ""}`}>
              {new Date(y, m - 1, day).toLocaleDateString(undefined, { weekday: "narrow" })}
            </span>
          );
        })}
      </div>
    </section>
  );
}
