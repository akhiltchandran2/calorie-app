"use client";

import { useCallback, useEffect, useState } from "react";
import { deletePlanned, getPlanned, logPlanned, type PlannedMeal } from "@/lib/plan";
import { isMissingSchema } from "@/lib/data";
import { snackError } from "@/lib/snackbar";

export default function PlannedMeals({ day, onLogged }: { day: string; onLogged: (kcal: number) => void }) {
  const [rows, setRows] = useState<PlannedMeal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await getPlanned(day));
    } catch (e) {
      // Before migration 005 there is nothing planned: show nothing.
      if (isMissingSchema(e)) setRows([]);
      else setError(e instanceof Error ? e.message : "Could not load planned meals.");
    } finally {
      setLoading(false);
    }
  }, [day]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  const act = async (p: PlannedMeal, log: boolean) => {
    setBusy(p.id);
    try {
      if (log) onLogged(await logPlanned(p));
      else await deletePlanned(p.id);
      await load();
    } catch (e) {
      snackError(e instanceof Error ? e.message : "Could not update planned meal.");
    } finally {
      setBusy(null);
    }
  };
  // Most days have nothing planned, so stay out of the way while loading instead of
  // flashing a line that then disappears and moves the page.
  if (loading) return null;
  if (error)
    return (
      <div className="text-sm text-muted">
        {error}{" "}
        <button className="underline" onClick={() => void load()}>
          Retry
        </button>
      </div>
    );
  if (!rows.length) return null;
  const total = rows.reduce((sum, p) => sum + p.items.reduce((n, i) => n + Number(i.kcal || 0), 0), 0);
  return (
    <section className="space-y-2" aria-label="Planned meals">
      {rows.map((p) => (
        <article
          key={p.id}
          className="flex items-center gap-3 rounded-2xl border border-dashed border-muted/40 bg-surface-2 p-3"
        >
          <div className="min-w-0 flex-1">
            <span className="text-xs font-semibold text-muted">Planned · {p.meal_type}</span>
            <p className="truncate font-semibold">{p.title}</p>
            <p className="text-xs text-muted">
              {Math.round(p.items.reduce((n, i) => n + Number(i.kcal || 0), 0))} kcal
            </p>
          </div>
          <button
            className="btn-secondary text-sm"
            disabled={busy === p.id}
            onClick={() => void act(p, true)}
          >
            Log it
          </button>
          <button
            className="btn-ghost text-sm"
            aria-label={`Remove ${p.title}`}
            disabled={busy === p.id}
            onClick={() => void act(p, false)}
          >
            Remove
          </button>
        </article>
      ))}
      <p className="text-xs text-muted">Planned total: {Math.round(total)} kcal</p>
    </section>
  );
}
