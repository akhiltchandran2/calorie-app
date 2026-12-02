"use client";

import { useEffect, useState } from "react";
import { createHealthKey, deleteHealthKey, hasHealthKey } from "@/lib/data";
import { feedback } from "@/lib/feedback";
import { snack, snackError } from "@/lib/snackbar";
import Icon from "@/components/ui/Icon";

// Missing table: migration 004_health.sql has not been run yet.
const needsSetup = (e: unknown) =>
  ["42P01", "PGRST205"].includes(String((e as { code?: string } | null)?.code));

const STEPS = [
  "Open Shortcuts on your iPhone and make a new shortcut.",
  "Add Find Health Samples: Type Active Energy, Start Date is today. Then Calculate Statistics: Sum.",
  "Do the same for Steps and for Exercise Minutes (Sum each).",
  "For sleep: Find Health Samples, Type Sleep Analysis, Start Date in the last 1 day, Value is not Awake and not In Bed. Repeat with each: Get Time Between Dates (Start Date to End Date, in minutes). Then Calculate Statistics: Sum of Repeat Results.",
  "Add Find Health Samples: Type Workouts, Start Date is today. Repeat with each: a Dictionary with name (Type), start (Start Date, formatted ISO 8601), end (End Date, ISO 8601) and kcal (if shown).",
  "Add Get Contents of URL with the sync URL below. Method POST. Header Authorization = Bearer and your key. Request Body JSON: date (Current Date, format yyyy-MM-dd), active_kcal, steps, exercise_min, sleep_min, workouts (Repeat Results).",
  "In Automation, add Time of Day (for example 9 PM, daily) to run the shortcut without asking.",
];

// Me screen: connect Apple Health via an iOS Shortcut and a personal sync key.
export default function AppleHealth() {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [setup, setSetup] = useState(false);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  // Steps only show after a tap, so this never runs during server rendering.
  const url = showSteps ? `${window.location.origin}/api/health/sync` : "";

  useEffect(() => {
    hasHealthKey()
      .then(setConnected)
      .catch((e) => (needsSetup(e) ? setSetup(true) : setConnected(false)));
  }, []);

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      feedback("tap", 8);
      snack(`${what} copied.`);
    } catch {
      snackError(`Couldn't copy. Select the ${what.toLowerCase()} and copy it by hand.`);
    }
  };

  const connect = async () => {
    setBusy(true);
    try {
      setKey(await createHealthKey());
      setConnected(true);
      setShowSteps(true);
      feedback("success", [10, 40, 10]);
    } catch (e) {
      if (needsSetup(e)) setSetup(true);
      else snackError(e instanceof Error ? e.message : "Couldn't create a sync key.");
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      await deleteHealthKey();
      setKey("");
      setConnected(false);
      snack("Apple Health disconnected. Synced data stays.");
    } catch (e) {
      snackError(e instanceof Error ? e.message : "Couldn't disconnect.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card p-4" aria-label="Apple Health">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--fat)]/15 text-[var(--fat)]">
          <Icon name="run" size={22} filled />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">Apple Health</h2>
          <p className="text-xs text-muted">
            {setup
              ? "Needs a database update: run supabase/migrations/004_health.sql in Supabase."
              : connected
                ? "Connected. Your Shortcut sends active calories, steps and exercise minutes."
                : "Bring in active calories, steps and exercise minutes (and workouts if you build your own Shortcut) from Apple Health."}
          </p>
        </div>
      </div>

      {!setup && connected !== null && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={connect} disabled={busy} className="btn-primary min-h-11 px-4 text-sm">
            {connected ? "New sync key" : "Connect"}
          </button>
          <button
            onClick={() => setShowSteps((v) => !v)}
            aria-expanded={showSteps}
            className="btn-secondary min-h-11 px-4 text-sm"
          >
            {showSteps ? "Hide setup" : "Setup steps"}
          </button>
          {connected && (
            <button
              onClick={disconnect}
              disabled={busy}
              className="min-h-11 px-3 text-sm font-semibold text-muted"
            >
              Disconnect
            </button>
          )}
        </div>
      )}

      {key && (
        <div className="mt-3 rounded-2xl bg-surface-2 p-3">
          <p className="text-xs font-semibold text-muted">
            Your sync key. It is shown only once; making a new one stops the old one.
          </p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all text-xs">{key}</code>
            <button
              onClick={() => copy(key, "Key")}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-background"
              aria-label="Copy sync key"
            >
              <Icon name="copy" size={18} />
            </button>
          </div>
        </div>
      )}

      {showSteps && !setup && (
        <div className="mt-3 space-y-3">
          <ol className="list-decimal space-y-1.5 pl-5 text-sm">
            <li>Copy your sync key (tap Connect or New sync key if it is not shown).</li>
            <li>Get the Shortcut on your iPhone and paste the key when Shortcuts asks.</li>
            <li>In Shortcuts &gt; Automation, add Time of Day (for example 9 PM, daily) to run it.</li>
          </ol>
          <a
            href="/snap-track-health.shortcut"
            className="btn-primary flex min-h-11 items-center justify-center gap-2 text-sm"
          >
            <Icon name="run" size={18} filled />
            Get the Shortcut
          </a>
          <p className="pt-1 text-xs font-semibold text-muted">Or build it yourself:</p>
          <div className="flex items-center gap-2 rounded-2xl bg-surface-2 p-3">
            <code className="min-w-0 flex-1 break-all text-xs">{url}</code>
            <button
              onClick={() => copy(url, "Sync URL")}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-background"
              aria-label="Copy sync URL"
            >
              <Icon name="copy" size={18} />
            </button>
          </div>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm">
            {STEPS.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
