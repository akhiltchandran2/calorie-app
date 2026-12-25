"use client";
import { useEffect, useMemo, useState } from "react";
import { getDayTotals, searchLoggedFoods, type DayTotals, type FoodMatch } from "@/lib/data";
import Sheet from "@/components/ui/Sheet";
import Icon from "@/components/ui/Icon";
import { useSnackError } from "@/lib/snackbar";

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const keyOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export default function History({
  open,
  onClose,
  onSelect,
  goal,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (date: Date) => void;
  goal: number;
}) {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [days, setDays] = useState<DayTotals[]>([]);
  const [error, setError] = useState("");
  useSnackError(error);
  const [loadedKey, setLoadedKey] = useState("");
  const monthKey = keyOf(month);
  const loading = loadedKey !== monthKey;
  useEffect(() => {
    if (!open) return;
    // Ignore a slower reply for a month the user has already left.
    let live = true;
    const next = new Date(month.getFullYear(), month.getMonth() + 1, 1);
    getDayTotals(month, next)
      .then((d) => {
        if (!live) return;
        setDays(d);
        setLoadedKey(keyOf(month));
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : "Couldn't load history."));
    return () => {
      live = false;
    };
  }, [open, month]);
  const cells = useMemo(() => {
    const offset = (month.getDay() + 6) % 7;
    return [
      ...Array(offset).fill(null),
      ...Array.from(
        { length: new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() },
        (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1),
      ),
    ];
  }, [month]);
  const today = startOfDay(new Date());

  // This month at a glance, from the days with meals.
  const summary = useMemo(() => {
    const logged = days.filter((d) => d.meals > 0 && new Date(`${d.date}T00:00`) < today);
    if (!logged.length) return null;
    const avg = (pick: (d: DayTotals) => number) => logged.reduce((n, d) => n + pick(d), 0) / logged.length;
    const near = logged.filter((d) => d.kcal >= goal * 0.9 && d.kcal <= goal * 1.1).length;
    return { logged: logged.length, kcal: avg((d) => d.kcal), protein: avg((d) => d.protein_g), near };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, goal]);

  // Search every food you've logged, to find when you last had it.
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ q: string; foods: FoodMatch[] } | null>(null);
  const searching = query.trim().length >= 2;
  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 2) return;
    let live = true;
    const timer = setTimeout(() => {
      searchLoggedFoods(q)
        .then((foods) => live && setFound({ q, foods }))
        .catch((e) => live && setError(e instanceof Error ? e.message : "Couldn't search."));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [open, query]);
  const results = searching && found?.q === query.trim() ? found.foods : null;

  return (
    <Sheet open={open} onClose={onClose} title="History">
      <div className="space-y-4 pb-3">
        <input
          type="search"
          aria-label="Search foods you've logged"
          placeholder="Search a food, like dosa"
          value={query}
          autoComplete="off"
          enterKeyHint="search"
          onChange={(e) => setQuery(e.target.value)}
          className="min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-base outline-none focus:ring-2 focus:ring-brand"
        />
        {searching ? (
          <div aria-live="polite" aria-busy={!results}>
            {!results ? (
              <p className="py-6 text-center text-sm text-muted">Searching…</p>
            ) : results.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">No logged food matches “{query.trim()}”.</p>
            ) : (
              <>
                <p className="mb-2 text-xs text-muted">
                  {results.length === 1
                    ? "1 time"
                    : `${results.length}${results.length >= 30 ? "+" : ""} times`}
                  , newest first. Tap one to open that day.
                </p>
                <ul className="divide-y divide-black/5 dark:divide-white/10">
                  {results.map((f, i) => {
                    const when = new Date(f.eaten_at);
                    return (
                      <li key={`${f.eaten_at}${i}`}>
                        <button
                          className="flex min-h-12 w-full items-center gap-3 rounded-xl px-1 py-2 text-left hover:bg-surface-2"
                          onClick={() => {
                            onSelect(when);
                            onClose();
                          }}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold">{f.name}</span>
                            <span className="block text-xs text-muted">
                              {when.toLocaleDateString(undefined, {
                                weekday: "short",
                                day: "numeric",
                                month: "short",
                                ...(when.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}),
                              })}
                              {" · "}
                              <span className="capitalize">{f.meal_type}</span>
                              {f.grams > 0 ? ` · ${Math.round(f.grams)} g` : ""}
                            </span>
                          </span>
                          <span className="shrink-0 text-sm font-semibold tabular-nums">
                            {Math.round(f.kcal)} kcal
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <button
                className="icon-btn"
                aria-label="Previous month"
                onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
              >
                <Icon name="chevron" className="rotate-180" />
              </button>
              <h2 className="font-bold">
                {month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
              </h2>
              <button
                className="icon-btn"
                aria-label="Next month"
                disabled={
                  new Date(month.getFullYear(), month.getMonth() + 1, 1) >
                  new Date(today.getFullYear(), today.getMonth() + 1, 1)
                }
                onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
              >
                <Icon name="chevron-right" />
              </button>
            </div>
            <div
              className={`history-cal grid grid-cols-7 gap-1 text-center transition-opacity ${loading ? "opacity-40" : ""}`}
              aria-busy={loading}
            >
              {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                <span key={`${d}${i}`} className="py-2 text-xs text-muted">
                  {d}
                </span>
              ))}
              {cells.map((date, i) => {
                if (!date) return <span key={`empty${i}`} />;
                const future = date > today;
                const entry = days.find((d) => d.date === keyOf(date));
                const pct = (entry?.kcal ?? 0) / Math.max(1, goal);
                const color = !entry?.meals
                  ? "transparent"
                  : pct < 0.9
                    ? "var(--protein)"
                    : pct <= 1.1
                      ? "var(--carbs)"
                      : "var(--fat)";
                return (
                  <button
                    key={keyOf(date)}
                    disabled={future}
                    aria-label={`${date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}${entry?.meals ? `, ${Math.round(entry.kcal)} kcal` : ", no meals"}`}
                    aria-current={keyOf(date) === keyOf(today) ? "date" : undefined}
                    className={`history-day flex min-h-11 flex-col items-center justify-center rounded-xl disabled:opacity-30 hover:bg-surface-2 ${keyOf(date) === keyOf(today) ? "font-semibold text-[var(--brand)]" : ""}`}
                    onClick={() => {
                      onSelect(date);
                      onClose();
                    }}
                  >
                    <span>{date.getDate()}</span>
                    <span className="history-dot mt-0.5 h-2 w-2 rounded-full" style={{ background: color }} />
                  </button>
                );
              })}
            </div>
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
              {[
                ["Under goal", "var(--protein)"],
                ["Near goal", "var(--carbs)"],
                ["Over goal", "var(--fat)"],
              ].map(([label, c]) => (
                <span key={label} className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full" style={{ background: c }} />
                  {label}
                </span>
              ))}
            </p>
            {summary && !loading && (
              <dl className="grid grid-cols-3 gap-2 rounded-2xl bg-surface-2 p-3 text-center">
                <div>
                  <dt className="text-xs text-muted">Days logged</dt>
                  <dd className="text-lg font-bold tabular-nums">{summary.logged}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Average</dt>
                  <dd className="text-lg font-bold tabular-nums">
                    {Math.round(summary.kcal).toLocaleString()}
                    <span className="text-xs font-semibold text-muted"> kcal</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Near goal</dt>
                  <dd className="text-lg font-bold tabular-nums">
                    {summary.near}
                    <span className="text-xs font-semibold text-muted"> days</span>
                  </dd>
                </div>
                <p className="col-span-3 text-xs text-muted">
                  Average protein {Math.round(summary.protein)} g a day. Today isn&apos;t counted until
                  it&apos;s over.
                </p>
              </dl>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
