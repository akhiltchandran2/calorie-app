"use client";

import { useEffect, useState } from "react";
import { getActivity, type ActivityDay, type Workout } from "@/lib/data";
import Icon, { type IconName } from "@/components/ui/Icon";
import CountUp from "@/components/ui/CountUp";

// Apple Health activity for one day, synced by the iOS Shortcut. Hidden until
// there is something to show (or if Health sync is not set up).
export default function ActivityCard({ day, start }: { day: string; start: Date }) {
  const [data, setData] = useState<{ activity: ActivityDay | null; workouts: Workout[] } | null>(null);

  useEffect(() => {
    let live = true;
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    getActivity(day, start, end)
      .then((d) => live && setData(d))
      .catch(() => live && setData(null)); // tables missing or offline: stay hidden
    return () => {
      live = false;
    };
  }, [day, start]);

  const a = data?.activity;
  const workouts = data?.workouts ?? [];
  if (!data || (!a && workouts.length === 0)) return null;

  const stat = (
    icon: IconName,
    value: number | null | undefined,
    unit: string,
    label: string,
    delay: number,
  ) =>
    value === null || value === undefined ? null : (
      <div className="flex flex-col items-center gap-1 rounded-2xl bg-surface-2 px-2 py-3 text-center">
        <Icon name={icon} size={18} className="text-[var(--fat)]" />
        <span className="text-lg font-black leading-none">
          <CountUp value={value} delay={delay} />
          <span className="text-xs font-semibold text-muted"> {unit}</span>
        </span>
        <span className="text-[11px] font-semibold text-muted">{label}</span>
      </div>
    );

  return (
    <section className="appear card w-full p-4" aria-label="Activity from Apple Health">
      <div className="flex items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-[var(--fat)]/15 text-[var(--fat)]">
          <Icon name="run" size={20} filled />
        </span>
        <h2 className="flex-1 font-bold">Activity</h2>
        <span className="text-xs font-semibold text-muted">Apple Health</span>
      </div>
      {a && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {stat("flame", a.active_kcal, "kcal", "Active", 0)}
          {stat("timer", a.exercise_min, "min", "Exercise", 80)}
          {stat("steps", a.steps, "", "Steps", 160)}
        </div>
      )}
      {workouts.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2">
          {workouts.map((w) => (
            <li key={w.id} className="flex items-center gap-3 rounded-2xl bg-surface-2 px-3 py-2.5">
              <Icon name="run" size={20} className="shrink-0 text-muted" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold">{w.name}</span>
                <span className="block text-xs text-muted tabular-nums">
                  {new Date(w.started_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                  {w.duration_min !== null && ` · ${Math.round(w.duration_min)} min`}
                  {w.distance_km !== null &&
                    ` · ${w.distance_km.toLocaleString(undefined, { maximumFractionDigits: 2 })} km`}
                </span>
              </span>
              {w.kcal !== null && (
                <span className="shrink-0 text-sm font-black tabular-nums">{Math.round(w.kcal)} kcal</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
