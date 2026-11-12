"use client";

import { useEffect, useState } from "react";
import { getReminderSettings, updateReminderSettings, type ReminderSettings } from "@/lib/data";
import { disablePush, enablePush, pushSupport } from "@/lib/push-client";
import { supabase } from "@/lib/supabase";

const MEALS = ["Breakfast", "Lunch", "Dinner"];
const DEFAULT_TIMES = ["08:30", "13:30", "20:00"];

export default function Reminders() {
  const [settings, setSettings] = useState<ReminderSettings>({
    reminders_enabled: false,
    reminder_times: DEFAULT_TIMES,
    time_zone: "Asia/Kolkata",
  });
  const [support, setSupport] = useState<ReturnType<typeof pushSupport>>("unsupported");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void Promise.resolve().then(() => setSupport(pushSupport()));
    void getReminderSettings()
      .then((value) => {
        setSettings({
          ...value,
          reminder_times: MEALS.map((_, i) => value.reminder_times[i] || DEFAULT_TIMES[i]),
        });
      })
      .catch((error) => setMessage(error instanceof Error ? error.message : "Couldn't load reminders."));
  }, []);

  const save = async (next: ReminderSettings) => {
    setBusy(true);
    setMessage("");
    try {
      await updateReminderSettings({ ...next, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      setSettings(next);
      setMessage("Reminder settings saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn't save reminders.");
    } finally {
      setBusy(false);
    }
  };

  const toggle = async () => {
    setBusy(true);
    setMessage("");
    try {
      if (settings.reminders_enabled) {
        await disablePush();
        await save({ ...settings, reminders_enabled: false });
      } else {
        await enablePush();
        await save({ ...settings, reminders_enabled: true });
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn't update reminders.");
      setBusy(false);
    }
  };

  const sendTest = async () => {
    setBusy(true);
    setMessage("");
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
      setMessage("Test reminder sent.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn't send a test reminder.");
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

  return (
    <section className="card space-y-4 p-5" aria-label="Meal reminders">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">Meal reminders</h2>
          <p className="mt-1 text-sm text-muted">{help}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.reminders_enabled}
          disabled={busy || support !== "ok"}
          onClick={toggle}
          className={`min-h-11 rounded-full px-4 text-sm font-bold ${settings.reminders_enabled ? "bg-ink text-[var(--accent-fg)]" : "bg-surface-2"}`}
        >
          {settings.reminders_enabled ? "On" : "Off"}
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {MEALS.map((meal, i) => (
          <label
            key={meal}
            className="chip flex min-h-11 flex-col items-center justify-center gap-1 px-2 py-2 text-xs font-semibold"
          >
            {meal}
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
              className="w-full bg-transparent text-center text-sm text-ink"
            />
          </label>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3">
        <p role="status" className="text-sm text-muted">
          {message}
        </p>
        <button
          type="button"
          onClick={sendTest}
          disabled={busy || support !== "ok"}
          className="btn-secondary min-h-11 shrink-0 px-4 text-sm"
        >
          Send test
        </button>
      </div>
    </section>
  );
}
