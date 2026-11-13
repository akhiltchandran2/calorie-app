"use client";
import { useEffect, useMemo, useState } from "react";
import { getDayTotals, type DayTotals } from "@/lib/data";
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
  return (
    <Sheet open={open} onClose={onClose} title="History">
      <div className="space-y-4 pb-3">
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
          className={`grid grid-cols-7 gap-1 text-center transition-opacity ${loading ? "opacity-40" : ""}`}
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
                aria-label={`${date.toLocaleDateString()}${entry?.meals ? `, ${Math.round(entry.kcal)} kcal` : ", no meals"}`}
                className="flex min-h-11 flex-col items-center justify-center rounded-xl disabled:opacity-30 hover:bg-surface-2"
                onClick={() => {
                  onSelect(date);
                  onClose();
                }}
              >
                <span>{date.getDate()}</span>
                <span
                  className="mt-0.5 h-2 w-2 rounded-full"
                  style={{
                    background: color,
                    outline: entry?.meals ? "none" : "1px solid var(--text-muted, #888)",
                  }}
                />
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted">Dots show calories: under, near, or over your goal.</p>
      </div>
    </Sheet>
  );
}
