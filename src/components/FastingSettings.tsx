"use client";

import { useEffect, useState } from "react";
import { getFastingSettings, updateFastingSettings, type FastingSettings } from "@/lib/fasting";
import { snack, snackError } from "@/lib/snackbar";

const DEFAULT: FastingSettings = {
  fasting_enabled: false,
  eating_start: "12:00",
  eating_end: "20:00",
  time_zone: "Asia/Kolkata",
};
const PRESETS = [
  { name: "16:8", start: "12:00", end: "20:00" },
  { name: "14:10", start: "09:00", end: "19:00" },
  { name: "18:6", start: "12:00", end: "18:00" },
];

export default function FastingSettings() {
  const [settings, setSettings] = useState(DEFAULT);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    getFastingSettings()
      .then((value) => value && setSettings(value))
      .catch((error) =>
        snackError(error instanceof Error ? error.message : "Couldn't load fasting settings."),
      );
  }, []);

  const save = async (next: FastingSettings) => {
    setBusy(true);
    try {
      const settingsWithZone = { ...next, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone };
      await updateFastingSettings(settingsWithZone);
      setSettings(settingsWithZone);
      snack("Fasting settings saved.");
    } catch (error) {
      snackError(error instanceof Error ? error.message : "Couldn't save fasting settings.");
    } finally {
      setBusy(false);
    }
  };
  const on = settings.fasting_enabled;
  return (
    <section className="card space-y-4 p-5" aria-label="Fasting window settings">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-bold">Fasting window</h2>
          <p className="mt-0.5 text-sm text-muted">Track time between your eating windows.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Fasting window"
          disabled={busy}
          onClick={() => void save({ ...settings, fasting_enabled: !on })}
          className={`min-h-9 min-w-12 shrink-0 rounded-full px-3 text-xs font-bold disabled:opacity-50 ${on ? "bg-brand/15 text-brand" : "bg-surface-2 text-muted"}`}
        >
          {on ? "On" : "Off"}
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {PRESETS.map((preset) => {
          const selected = settings.eating_start === preset.start && settings.eating_end === preset.end;
          return (
            <button
              key={preset.name}
              type="button"
              aria-pressed={selected}
              disabled={busy}
              onClick={() => void save({ ...settings, eating_start: preset.start, eating_end: preset.end })}
              className={`min-h-12 rounded-2xl text-sm font-bold ${selected ? "bg-[var(--brand)] text-[var(--brand-ink)]" : "bg-surface-2"}`}
            >
              {preset.name}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {(["eating_start", "eating_end"] as const).map((field) => (
          <label key={field} className="flex flex-col gap-1 rounded-2xl bg-surface-2 px-3 py-2.5">
            <span className="text-xs font-semibold text-muted">
              {field === "eating_start" ? "Eating starts" : "Eating ends"}
            </span>
            <input
              aria-label={field === "eating_start" ? "Eating window start" : "Eating window end"}
              type="time"
              value={settings[field]}
              disabled={busy}
              onChange={(event) => setSettings({ ...settings, [field]: event.target.value })}
              onBlur={() => void save(settings)}
              className="w-full min-w-0 appearance-none bg-transparent text-left text-base font-semibold tabular-nums text-foreground [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-date-and-time-value]:text-left"
            />
          </label>
        ))}
      </div>
    </section>
  );
}
