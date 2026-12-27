"use client";

import { useEffect, useState } from "react";
import { getPatterns, type Patterns as PatternData } from "@/lib/insights";

const MIN_DAYS = 7;
const fmt = (n: number) => Math.round(n).toLocaleString();
const MEAL_NAME = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Snacks" } as const;

// Which weekdays and which meals push the day over budget, over the last four weeks.
export default function Patterns({ goal, demo }: { goal: number; demo?: PatternData }) {
  const [loaded, setData] = useState<PatternData | null>(null);
  const data = demo ?? loaded;
  const [error, setError] = useState(false);

  useEffect(() => {
    if (demo) return;
    let live = true;
    getPatterns(goal)
      .then((d) => live && setData(d))
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, [goal, demo]);

  const shell = (body: React.ReactNode, sub?: string) => (
    <section
      className="card w-full space-y-3 p-4"
      aria-label="What pushes you over"
      aria-busy={!data && !error}
    >
      <div>
        <h2 className="font-extrabold">What pushes you over</h2>
        <p className="text-xs text-muted">{sub ?? "Last 4 weeks"}</p>
      </div>
      {body}
    </section>
  );

  if (error)
    return shell(<p className="text-sm text-muted">Couldn’t load your patterns. Try again later.</p>);
  if (!data)
    return shell(
      <div className="space-y-2" aria-hidden>
        <div className="h-24 rounded-xl bg-surface-2" />
        <div className="h-16 rounded-xl bg-surface-2" />
      </div>,
    );
  if (data.loggedDays < MIN_DAYS)
    return shell(
      <p className="text-sm text-muted">
        Log meals on at least {MIN_DAYS} days to see which days and meals push you over. You have{" "}
        {data.loggedDays} so far.
      </p>,
    );
  const sub = `Last 4 weeks · over on ${data.overDays} of ${data.loggedDays} logged days`;
  if (!data.overDays)
    return shell(<p className="text-sm">You stayed within budget on every logged day. Nice work.</p>, sub);

  const top = Math.max(goal * 1.25, ...data.weekdays.map((d) => d.avg));
  const goalLine = 100 - (goal / top) * 100;
  const worstDay = [...data.weekdays]
    .filter((d) => d.logged)
    .sort((a, b) => b.over / b.logged - a.over / a.logged || b.avg - a.avg)[0];
  const worstMeal = data.meals[0];
  const mealTop = Math.max(...data.meals.map((m) => Math.max(m.usual, m.onOver)), 1);

  return shell(
    <>
      {worstMeal && worstMeal.delta > 50 && (
        <p className="text-sm">
          <b>{MEAL_NAME[worstMeal.type]}</b> {worstMeal.type === "snack" ? "add" : "adds"} the most:{" "}
          {fmt(worstMeal.delta)} kcal more on the days you go over.
          {worstDay && worstDay.over > 0 && (
            <>
              {" "}
              <b>
                {new Date(2024, 0, data.weekdays.indexOf(worstDay) + 1).toLocaleDateString(undefined, {
                  weekday: "long",
                })}
                s
              </b>{" "}
              go over most often, {worstDay.over} of {worstDay.logged}.
            </>
          )}
        </p>
      )}

      <div>
        <p className="mb-2 text-xs font-semibold text-muted">Average by weekday</p>
        <div className="relative h-24">
          <div
            className="absolute inset-x-0 border-t border-dashed border-current opacity-25"
            style={{ top: `${goalLine}%` }}
            aria-hidden
          />
          <div className="relative flex h-full items-end gap-2">
            {data.weekdays.map((d, i) => {
              const over = d.avg > goal * 1.05;
              const height = d.logged ? Math.max(4, (d.avg / top) * 100) : 0;
              return (
                <div
                  key={d.label}
                  className="flex h-full flex-1 flex-col justify-end"
                  role="img"
                  aria-label={
                    d.logged
                      ? `${d.label}: ${fmt(d.avg)} kcal on average, over on ${d.over} of ${d.logged}`
                      : `${d.label}: nothing logged`
                  }
                >
                  <span
                    className={`vivid-grow block w-full rounded-lg ${
                      !d.logged ? "h-1 bg-surface-2" : over ? "bg-danger" : "bg-brand"
                    }`}
                    style={{ ...(height ? { height: `${height}%` } : {}), animationDelay: `${i * 40}ms` }}
                  />
                </div>
              );
            })}
          </div>
        </div>
        <div className="mt-1.5 flex gap-2 text-center text-xs text-muted">
          {data.weekdays.map((d) => (
            <span key={d.label} className="flex-1">
              <span className="block font-semibold">{d.label.slice(0, 2)}</span>
              <span className={`block tabular-nums ${d.over ? "text-danger" : ""}`}>
                {d.logged ? `${d.over}/${d.logged}` : "–"}
              </span>
            </span>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold text-muted">Each meal, usual day vs over day</p>
        <ul className="space-y-2.5">
          {data.meals.map((m) => (
            <li key={m.type} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-semibold">{MEAL_NAME[m.type]}</span>
                <span className="tabular-nums text-muted">
                  {fmt(m.usual)} → <span className="text-foreground">{fmt(m.onOver)} kcal</span>
                  {Math.abs(m.delta) >= 20 && (
                    <span className={m.delta > 0 ? "text-danger" : "text-brand"}>
                      {" "}
                      {m.delta > 0 ? "+" : "−"}
                      {fmt(Math.abs(m.delta))}
                    </span>
                  )}
                </span>
              </div>
              <div className="relative h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                <span
                  className="absolute inset-y-0 left-0 rounded-full bg-danger/70 transition-[width] duration-500"
                  style={{ width: `${(m.onOver / mealTop) * 100}%` }}
                />
                <span
                  className="absolute inset-y-0 left-0 rounded-full bg-brand transition-[width] duration-500"
                  style={{ width: `${(Math.min(m.usual, m.onOver) / mealTop) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted">Over day: more than 5% past your {fmt(goal)} kcal budget.</p>
      </div>
    </>,
    sub,
  );
}
