"use client";

import { useEffect, useState } from "react";
import { getActivity, type ActivityDay, type Workout } from "@/lib/data";
import Icon from "@/components/ui/Icon";
import CountUp from "@/components/ui/CountUp";
import { sleepText } from "@/lib/sleep";

// "9:02 PM" today, "yesterday 9:02 PM", else "12 Nov".
function syncedText(iso: string) {
  const t = new Date(iso);
  const time = t.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86400000);
  if (days === 0) return time;
  if (days === 1) return `yesterday ${time}`;
  return t.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

// Runs the Apple Health Shortcut the setup on the Me screen installs. iOS opens
// Shortcuts to run it; the card reloads when the app comes back to the front.
export const SYNC_SHORTCUT = `shortcuts://run-shortcut?name=${encodeURIComponent("Sync to Snap & Track")}`;

// Apple Health activity for one day, synced by the iOS Shortcut. Hidden until
// there is something to show (or if Health sync is not set up).
export default function ActivityCard({
  day,
  start,
  demo,
}: {
  day: string;
  start: Date;
  // The preview page's sample data, so the card can be checked without a Health sync.
  demo?: { activity: ActivityDay | null; workouts: Workout[] };
}) {
  const [data, setData] = useState<{ activity: ActivityDay | null; workouts: Workout[] } | null>(
    demo ?? null,
  );
  const isDemo = !!demo;

  useEffect(() => {
    if (isDemo) return;
    let live = true;
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const load = () =>
      getActivity(day, start, end)
        .then((d) => live && setData(d))
        .catch(() => live && setData(null)); // tables missing or offline: stay hidden
    // Back from Shortcuts (or any app): pick up what the sync just sent.
    const onShow = () => document.visibilityState === "visible" && load();
    load();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [day, start, isDemo]);

  const a = data?.activity;
  const workouts = data?.workouts ?? [];
  // Only what Health actually sent: a missing value hides its tile, not a dash.
  const tiles = a
    ? [
        { label: "Active", value: a.active_kcal, unit: "kcal" },
        { label: "Exercise", value: a.exercise_min, unit: "min" },
        { label: "Steps", value: a.steps, unit: "today" },
      ].filter((t): t is { label: string; value: number; unit: string } => t.value !== null)
    : [];
  const sleep = a?.sleep_min ?? null;
  if (!data || (tiles.length === 0 && workouts.length === 0 && sleep === null)) return null;

  const tile = (
    cls: string,
    label: string,
    value: number | null | undefined,
    unit: string,
    delay: number,
  ) => (
    <div className={`card ${cls} @container flex min-h-28 min-w-0 flex-col justify-between rounded-3xl p-4`}>
      <p className="text-sm">{label}</p>
      {/* Long numbers (14,698 steps) shrink to fit the tile: each light digit is
          about 0.6em wide, so the size is capped at the tile width / digits. */}
      <p
        className="whitespace-nowrap font-light tracking-[-0.04em]"
        style={{
          fontSize: `min(1.875rem, calc(100cqi / ${0.6 * Math.max(3, (value ?? 0).toLocaleString().length)}))`,
        }}
      >
        {value === null || value === undefined ? "–" : <CountUp value={value} delay={delay} />}
        {unit && <span className="block text-sm tracking-normal opacity-80">{unit}</span>}
      </p>
    </div>
  );

  // Same language as the hero: a short label with a muted detail line, then flat tiles.
  return (
    <section className="appear flex w-full flex-col gap-2.5" aria-label="Activity from Apple Health">
      <div className="flex items-center justify-between gap-3 px-1">
        <p className="min-w-0 text-sm leading-tight">
          Activity
          <br />
          <span className="text-muted">
            From Apple Health{a?.synced_at ? `, synced ${syncedText(a.synced_at)}` : ""}
          </span>
        </p>
        <a href={SYNC_SHORTCUT} className="chip inline-flex shrink-0 items-center gap-1.5 text-sm normal-case" aria-label="Sync Apple Health now">
          <Icon name="refresh" size={16} />
          Sync now
        </a>
      </div>
      {tiles.length > 0 && (
        <div className={`grid gap-2.5 ${["", "grid-cols-1", "grid-cols-2", "grid-cols-3"][tiles.length]}`}>
          {tiles.map((t, i) => tile(i === 0 ? "mtile-2" : "mtile-3", t.label, t.value, t.unit, i * 80))}
        </div>
      )}
      {sleep !== null && (
        // The night before this day, from Apple Health's Sleep Analysis.
        <div className="card flex min-h-16 items-center gap-3 p-3" aria-label={`Slept ${sleepText(sleep)} the night before`}>
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-surface-2">
            <Icon name="moon" size={22} className="text-muted" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold">Sleep</span>
            <span className="block text-xs text-muted">The night before</span>
          </span>
          <span className="shrink-0 text-lg font-black tabular-nums">{sleepText(sleep)}</span>
        </div>
      )}
      {workouts.map((w) => (
        <div key={w.id} className="card flex min-h-16 items-center gap-3 p-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-surface-2">
            <Icon name="run" size={22} className="text-muted" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold">{w.name}</span>
            <span className="block text-xs text-muted tabular-nums">
              {new Date(w.started_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
              {w.duration_min !== null && ` · ${Math.round(w.duration_min)} min`}
              {w.distance_km !== null &&
                ` · ${w.distance_km.toLocaleString(undefined, { maximumFractionDigits: 2 })} km`}
            </span>
          </span>
          {w.kcal !== null && (
            <span className="shrink-0 text-lg font-black text-brand tabular-nums">{Math.round(w.kcal)}</span>
          )}
        </div>
      ))}
    </section>
  );
}
