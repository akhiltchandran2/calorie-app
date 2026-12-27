"use client";

import { useEffect, useState } from "react";
import { getReminderSettings, updateReminderSettings, type ReminderSettings } from "@/lib/data";
import { deviceSubscribed, disablePush, enablePush, healPush, pushSupport } from "@/lib/push-client";
import { supabase } from "@/lib/supabase";
import { snack, snackError } from "@/lib/snackbar";

const MEALS = ["Breakfast", "Lunch", "Dinner"];
// reminder_times[3] is the evening recap and [4] the afternoon protein nudge:
// a time, or "off". The reminders job reads a missing entry as 21:00 and 16:00.
const DEFAULT_TIMES = ["08:30", "13:30", "20:00", "21:00", "16:00"];
const RECAP = 3;
const NUDGE = 4;

// demo: the preview page shows reminders on, with this phone not set up yet.
export default function Reminders({ demo = false }: { demo?: boolean }) {
  const [settings, setSettings] = useState<ReminderSettings>({
    reminders_enabled: demo,
    reminder_times: DEFAULT_TIMES,
    time_zone: "Asia/Kolkata",
  });
  const [support, setSupport] = useState<Awaited<ReturnType<typeof pushSupport>>>(
    demo ? "ok" : "unsupported",
  );
  const [busy, setBusy] = useState(false);
  // Reminders can be on for the account while this phone has no subscription
  // (it moved to a new address, or notifications were reset). Then nothing arrives.
  const [deviceOn, setDeviceOn] = useState<boolean | null>(demo ? false : null);

  useEffect(() => {
    if (demo) return;
    void pushSupport().then(setSupport);
    void healPush()
      .catch(() => false)
      .then(() => deviceSubscribed())
      .then(setDeviceOn)
      .catch(() => setDeviceOn(null));
    void getReminderSettings()
      .then((value) => {
        setSettings({
          ...value,
          reminder_times: DEFAULT_TIMES.map((time, i) => value.reminder_times[i] || time),
        });
      })
      .catch((error) => snackError(error instanceof Error ? error.message : "Couldn't load reminders."));
  }, [demo]);

  const save = async (next: ReminderSettings) => {
    setBusy(true);
    try {
      await updateReminderSettings({ ...next, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      setSettings(next);
      snack("Reminder settings saved.");
    } catch (error) {
      snackError(error instanceof Error ? error.message : "Couldn't save reminders.");
    } finally {
      setBusy(false);
    }
  };

  const toggle = async () => {
    setBusy(true);
    try {
      if (settings.reminders_enabled) {
        await disablePush();
        await save({ ...settings, reminders_enabled: false });
      } else {
        await enablePush();
        setDeviceOn(true);
        await save({ ...settings, reminders_enabled: true });
      }
    } catch (error) {
      snackError(error instanceof Error ? error.message : "Couldn't update reminders.");
      setBusy(false);
    }
  };

  const sendTest = async () => {
    setBusy(true);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Sign in to send a test reminder.");
      const response = await fetch("/api/cron/reminders?test=1", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Couldn't send a test reminder.");
      snack("Test reminder sent.");
    } catch (error) {
      snackError(error instanceof Error ? error.message : "Couldn't send a test reminder.");
    } finally {
      setBusy(false);
    }
  };

  const help =
    support === "unsupported"
      ? "This browser does not support push notifications."
      : support === "needs-install"
        ? "Add this app to your Home Screen, then open it there to enable reminders."
        : support === "no-key"
          ? "Push reminders need a VAPID public key configured by the app owner."
          : "Get a notification when it is time to log a meal.";

  const fixDevice = async () => {
    setBusy(true);
    try {
      await enablePush();
      setDeviceOn(true);
      snack("Notifications are on for this phone.");
    } catch (error) {
      snackError(error instanceof Error ? error.message : "Couldn't turn on notifications.");
    } finally {
      setBusy(false);
    }
  };

  const on = settings.reminders_enabled;
  const nudgeOn = settings.reminder_times[NUDGE] !== "off";
  const setNudge = (time: string) => {
    const reminder_times = [...settings.reminder_times];
    reminder_times[NUDGE] = time;
    setSettings({ ...settings, reminder_times });
  };
  const recapOn = settings.reminder_times[RECAP] !== "off";
  const setRecap = (time: string) => {
    const reminder_times = [...settings.reminder_times];
    reminder_times[RECAP] = time;
    setSettings({ ...settings, reminder_times });
  };
  return (
    <section className="card space-y-4 p-5" aria-label="Meal reminders">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-bold">Meal reminders</h2>
          <p className="mt-0.5 text-sm text-muted">{help}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Meal reminders"
          disabled={busy || support !== "ok"}
          onClick={toggle}
          className={`min-h-9 min-w-12 shrink-0 rounded-full px-3 text-xs font-bold disabled:opacity-50 ${
            on ? "bg-brand/15 text-brand" : "bg-surface-2 text-muted"
          }`}
        >
          {on ? "On" : "Off"}
        </button>
      </div>
      {on && support === "ok" && deviceOn === false && (
        <div className="flex items-center gap-3 rounded-2xl bg-brand/10 px-3 py-3" role="status">
          <p className="min-w-0 flex-1 text-sm">
            Reminders are on, but this phone isn&apos;t set up to get them yet.
          </p>
          <button
            type="button"
            onClick={fixDevice}
            disabled={busy}
            className="btn-primary min-h-9 shrink-0 px-3 text-xs disabled:opacity-50"
          >
            Turn on here
          </button>
        </div>
      )}
      {/* One rounded tile per meal, like the stat tiles elsewhere. */}
      <div className={`grid grid-cols-3 gap-2 transition-opacity ${on ? "" : "opacity-60"}`}>
        {MEALS.map((meal, i) => (
          <label key={meal} className="flex flex-col gap-1 rounded-2xl bg-surface-2 px-2.5 py-3">
            <span className="text-xs font-semibold text-muted">{meal}</span>
            <input
              aria-label={`${meal} reminder time`}
              type="time"
              value={settings.reminder_times[i] || DEFAULT_TIMES[i]}
              disabled={busy}
              onChange={(event) => {
                const reminder_times = [...settings.reminder_times];
                reminder_times[i] = event.target.value;
                setSettings({ ...settings, reminder_times });
              }}
              onBlur={() => void save(settings)}
              className="w-full min-w-0 appearance-none bg-transparent text-left text-base [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-date-and-time-value]:text-left font-semibold tabular-nums text-foreground"
            />
          </label>
        ))}
      </div>
      <div
        className={`flex items-center gap-3 rounded-2xl bg-surface-2 px-3 py-3 transition-opacity ${on ? "" : "opacity-60"}`}
      >
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Evening recap</p>
          <p className="text-xs text-muted">
            Calories and protein for the day, or a nudge if nothing is logged.
          </p>
        </div>
        {recapOn && (
          <input
            aria-label="Evening recap time"
            type="time"
            value={settings.reminder_times[RECAP]}
            disabled={busy}
            onChange={(event) => setRecap(event.target.value)}
            onBlur={() => void save(settings)}
            className="w-24 min-w-0 appearance-none bg-transparent text-right text-base [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-date-and-time-value]:text-right font-semibold tabular-nums text-foreground"
          />
        )}
        <button
          type="button"
          role="switch"
          aria-checked={recapOn}
          aria-label="Evening recap"
          disabled={busy}
          onClick={() => {
            const reminder_times = [...settings.reminder_times];
            reminder_times[RECAP] = recapOn ? "off" : DEFAULT_TIMES[RECAP];
            void save({ ...settings, reminder_times });
          }}
          className={`min-h-9 min-w-12 shrink-0 rounded-full px-3 text-xs font-bold ${
            recapOn ? "bg-brand/15 text-brand" : "bg-surface text-muted"
          }`}
        >
          {recapOn ? "On" : "Off"}
        </button>
      </div>
      <div
        className={`flex items-center gap-3 rounded-2xl bg-surface-2 px-3 py-3 transition-opacity ${on ? "" : "opacity-60"}`}
      >
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Protein nudge</p>
          <p className="text-xs text-muted">Protein still to go, with a food that fits your calories.</p>
        </div>
        {nudgeOn && (
          <input
            aria-label="Protein nudge time"
            type="time"
            value={settings.reminder_times[NUDGE]}
            disabled={busy}
            onChange={(event) => setNudge(event.target.value)}
            onBlur={() => void save(settings)}
            className="w-24 min-w-0 appearance-none bg-transparent text-right text-base [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-date-and-time-value]:text-right font-semibold tabular-nums text-foreground"
          />
        )}
        <button
          type="button"
          role="switch"
          aria-checked={nudgeOn}
          aria-label="Protein nudge"
          disabled={busy}
          onClick={() => {
            const reminder_times = [...settings.reminder_times];
            reminder_times[NUDGE] = nudgeOn ? "off" : DEFAULT_TIMES[NUDGE];
            void save({ ...settings, reminder_times });
          }}
          className={`min-h-9 min-w-12 shrink-0 rounded-full px-3 text-xs font-bold ${
            nudgeOn ? "bg-brand/15 text-brand" : "bg-surface text-muted"
          }`}
        >
          {nudgeOn ? "On" : "Off"}
        </button>
      </div>
      <button
        type="button"
        onClick={sendTest}
        disabled={busy || support !== "ok"}
        className="btn-secondary min-h-11 w-full text-sm disabled:opacity-50"
      >
        Send a test reminder
      </button>
    </section>
  );
}
