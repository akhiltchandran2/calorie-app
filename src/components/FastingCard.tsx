"use client";

import { useEffect, useState } from "react";
import { fastingState, getFastingSettings } from "@/lib/fasting";
import { isMissingSchema } from "@/lib/data";
import { snackError } from "@/lib/snackbar";

export default function FastingCard() {
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof getFastingSettings>>>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let live = true;
    getFastingSettings()
      .then((value) => live && setSettings(value))
      .catch((e) => live && !isMissingSchema(e) && snackError("Couldn't load fasting window."));
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  if (!settings?.fasting_enabled) return null;
  const state = fastingState(now, settings.eating_start, settings.eating_end);
  const remaining = Math.max(0, state.endsAt.getTime() - now.getTime());
  const totalMinutes = Math.ceil(remaining / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const label = state.phase === "eating" ? "Eating window" : "Fasting";
  const ring = `conic-gradient(var(--brand) ${state.progress * 360}deg, rgb(0 0 0 / 10%) 0deg)`;
  return (
    <section className="card mtile-1 w-full rounded-3xl p-4" aria-label="Fasting window">
      <div className="flex items-start justify-between">
        <p className="text-sm">{label}</p>
        <span className="text-xs font-semibold tracking-wide text-muted">{state.phase.toUpperCase()}</span>
      </div>
      <div className="mt-3 flex items-center gap-4">
        <div
          className="grid size-20 shrink-0 place-items-center rounded-full"
          style={{ background: ring }}
          aria-hidden="true"
        >
          <div className="grid size-[4.25rem] place-items-center rounded-full bg-surface-1 text-xs font-semibold tabular-nums">
            {Math.round(state.progress * 100)}%
          </div>
        </div>
        <div>
          <p className="text-3xl font-light tracking-[-0.04em] tabular-nums">
            {hours} h {minutes} m
          </p>
          <p className="mt-1 text-sm text-muted">
            {state.phase === "eating" ? "Fasting starts" : "Eating window opens"} in {hours} h {minutes} m
          </p>
          {state.phase === "fasting" && (
            <p className="mt-1 text-xs text-muted">{state.hoursFasted.toFixed(1)} h fasted</p>
          )}
        </div>
      </div>
    </section>
  );
}
