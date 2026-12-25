"use client";

import { useEffect, useState } from "react";
import {
  CAFFEINE_LIMIT_MG,
  LIMIT_SOURCE,
  PRESETS,
  addCaffeine,
  caffeineNeedsSetup,
  deleteCaffeine,
  frenchPressMg,
  getCaffeine,
  lastCaffeine,
  type CaffeineEntry,
  type CaffeinePreset,
} from "@/lib/caffeine";
import { combineDrinks } from "@/lib/caffeineFood";
import type { Meal } from "@/lib/data";
import { feedback } from "@/lib/feedback";
import { snack, useSnackError } from "@/lib/snackbar";
import Icon from "@/components/ui/Icon";
import Sheet from "@/components/ui/Sheet";

const SIZES = [
  { label: "½", factor: 0.5 },
  { label: "1", factor: 1 },
  { label: "1½", factor: 1.5 },
  { label: "2", factor: 2 },
];
const STRENGTHS = [
  { label: "Light", factor: 0.75 },
  { label: "Regular", factor: 1 },
  { label: "Strong", factor: 1.3 },
];
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

// Caffeine on one local day: today's total against the daily limit, the drinks, and a
// sheet of coffee and tea presets you can resize.
// hideLabel: inside a sheet that is already titled Caffeine.
export default function CaffeineCard({
  day,
  start,
  isToday,
  hideLabel = false,
  meals = [],
}: {
  day: string;
  start: Date;
  isToday: boolean;
  hideLabel?: boolean;
  // The day's meals: tea, coffee and the like logged in a meal count too.
  meals?: Meal[];
}) {
  const [entries, setEntries] = useState<CaffeineEntry[]>([]);
  const [last, setLast] = useState<CaffeineEntry | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [setup, setSetup] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  useSnackError(error);

  useEffect(() => {
    let live = true;
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    Promise.all([getCaffeine(start, end), lastCaffeine()])
      .then(([list, recent]) => {
        if (!live) return;
        setEntries(list);
        setLast(recent);
      })
      .catch((e) => live && (caffeineNeedsSetup(e) ? setSetup(true) : setError("Couldn't load caffeine.")))
      .finally(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, [day, start]);

  const shown = combineDrinks(entries, meals);
  const total = shown.reduce((n, e) => n + e.mg, 0);
  const pct = Math.min(1, total / CAFFEINE_LIMIT_MG);
  const over = total > CAFFEINE_LIMIT_MG;
  const near = !over && total >= CAFFEINE_LIMIT_MG * 0.75;

  // New drinks land on the day being viewed: now for today, noon for a past day.
  const when = () => {
    if (isToday) return new Date();
    const at = new Date(start);
    at.setHours(12, 0, 0, 0);
    return at;
  };

  const add = async (drink: string, mg: number) => {
    setAdding(false);
    try {
      const entry = await addCaffeine(drink, mg, when());
      const next = [...entries, entry].sort((a, b) => a.taken_at.localeCompare(b.taken_at));
      setEntries(next);
      setLast(entry);
      const sum = combineDrinks(next, meals).reduce((n, e) => n + e.mg, 0);
      if (total <= CAFFEINE_LIMIT_MG && sum > CAFFEINE_LIMIT_MG) {
        feedback("toggle", [20, 60, 20]);
        snack(`That's ${sum} mg today, over the ${CAFFEINE_LIMIT_MG} mg daily limit.`, { kind: "info" });
      } else feedback("pop", 8);
    } catch (e) {
      if (caffeineNeedsSetup(e)) setSetup(true);
      else setError(e instanceof Error ? e.message : "Couldn't save that drink.");
    }
  };

  const remove = async (entry: CaffeineEntry) => {
    const before = entries;
    setEntries(entries.filter((e) => e.id !== entry.id));
    feedback("tap", 8);
    try {
      await deleteCaffeine(entry.id);
    } catch {
      setEntries(before);
      setError("Couldn't remove that drink.");
    }
  };

  if (setup)
    return (
      <section className="card w-full rounded-3xl p-4" aria-label="Caffeine">
        <p className="text-sm">Caffeine.</p>
        <p className="mt-1 text-sm text-muted">
          Needs a database update. Run <b>supabase/migrations/007_caffeine.sql</b> in Supabase.
        </p>
      </section>
    );

  const pill = "rounded-full bg-black/10 px-2.5 py-0.5 text-xs font-semibold dark:bg-white/15";
  return (
    <section className="card w-full rounded-3xl p-4" aria-label="Caffeine" aria-busy={!loaded}>
      {(!hideLabel || total > 0) && (
        <div className={`flex items-start ${hideLabel ? "justify-end" : "justify-between"}`}>
          {!hideLabel && <p className="text-sm">Caffeine.</p>}
          {/* Nothing to judge before the first drink. */}
          {total > 0 && (
            <span className={`${pill} ${over ? "text-danger" : ""}`}>
              {over ? "Over the limit" : near ? "Getting high" : "Within limit"}
            </span>
          )}
        </div>
      )}
      <p
        className={`${!hideLabel || total > 0 ? "mt-3" : ""} text-4xl font-light tracking-[-0.04em] tabular-nums`}
        aria-live="polite"
      >
        <span className={over ? "text-danger" : ""}>{total}</span>
        <span className="text-base tracking-normal"> / {CAFFEINE_LIMIT_MG} mg</span>
      </p>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/15">
        <div
          className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
          style={{
            width: `${pct * 100}%`,
            background: over ? "var(--danger)" : near ? "var(--fat)" : "var(--brand)",
          }}
        />
      </div>

      {shown.length > 0 && (
        <ul className="mt-3 space-y-1" aria-label="Drinks">
          {shown.map((e) => (
            <li key={e.id} className="flex min-h-10 items-center gap-3 text-sm">
              <span className="w-16 shrink-0 text-muted tabular-nums">{time(e.taken_at)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{e.drink}</span>
                {e.fromMeal && <span className="block text-xs text-muted">From your {e.fromMeal.type}</span>}
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{e.mg} mg</span>
              {e.fromMeal ? (
                // Counted from the meal: change or delete the meal to change it.
                <span className="h-9 w-9 shrink-0" aria-hidden />
              ) : (
                <button
                  type="button"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2"
                  aria-label={`Remove ${e.drink} at ${time(e.taken_at)}`}
                  onClick={() => void remove(e as CaffeineEntry)}
                >
                  <Icon name="close" size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {shown.some((e) => e.fromMeal) && (
        <p className="mt-2 text-xs text-muted">
          Drinks from a meal are estimated from the portion. Edit or delete the meal to change them.
        </p>
      )}

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          disabled={!loaded}
          onClick={() => setAdding(true)}
          className="btn-primary inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 text-sm disabled:opacity-40"
        >
          <Icon name="plus" size={18} />
          Add a drink
        </button>
        {last && (
          <button
            type="button"
            disabled={!loaded}
            onClick={() => void add(last.drink, last.mg)}
            className="inline-flex min-h-11 max-w-[55%] items-center justify-center rounded-full bg-black/10 px-4 text-sm font-semibold transition-transform active:scale-95 disabled:opacity-40 dark:bg-white/15"
            aria-label={`Add ${last.drink} again, ${last.mg} mg`}
          >
            <span className="truncate">Again: {last.drink}</span>
          </button>
        )}
      </div>

      <AddDrink open={adding} onClose={() => setAdding(false)} onAdd={(drink, mg) => void add(drink, mg)} />
    </section>
  );
}

function AddDrink({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (drink: string, mg: number) => void;
}) {
  const [preset, setPreset] = useState<CaffeinePreset | "press" | "custom">("press");
  const [size, setSize] = useState(1);
  const [strength, setStrength] = useState(1);
  const [tbsp, setTbsp] = useState(3);
  const [made, setMade] = useState(2);
  const [drunk, setDrunk] = useState(1);
  const [customName, setCustomName] = useState("");
  const [customMg, setCustomMg] = useState(150);

  const mg =
    preset === "press"
      ? frenchPressMg(tbsp, made, drunk)
      : preset === "custom"
        ? customMg
        : Math.round(preset.mg * size * strength);
  const name =
    preset === "press"
      ? `French press${drunk !== 1 ? ` ×${drunk}` : ""}`
      : preset === "custom"
        ? customName.trim() || "Caffeine"
        : `${preset.name}${size !== 1 ? ` ×${SIZES.find((s) => s.factor === size)?.label}` : ""}${strength !== 1 ? `, ${STRENGTHS.find((s) => s.factor === strength)?.label.toLowerCase()}` : ""}`;

  const chip = (on: boolean) =>
    `min-h-10 rounded-full px-3.5 text-sm font-semibold ${on ? "bg-[var(--brand)] text-[var(--brand-ink)]" : "bg-surface-2"}`;
  return (
    <Sheet open={open} onClose={onClose} title="Add a drink">
      <div className="space-y-4 pb-2">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Drink">
          <button
            type="button"
            role="radio"
            aria-checked={preset === "press"}
            className={chip(preset === "press")}
            onClick={() => setPreset("press")}
          >
            French press
          </button>
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={preset !== "press" && preset !== "custom" && preset.id === p.id}
              className={chip(preset !== "press" && preset !== "custom" && preset.id === p.id)}
              onClick={() => setPreset(p)}
            >
              {p.name}
            </button>
          ))}
          <button
            type="button"
            role="radio"
            aria-checked={preset === "custom"}
            className={chip(preset === "custom")}
            onClick={() => setPreset("custom")}
          >
            Other
          </button>
        </div>

        <div className="space-y-3 rounded-2xl bg-surface-2/60 p-3">
          {preset === "press" ? (
            <>
              <Stepper
                label="Ground coffee (tbsp)"
                value={tbsp}
                set={setTbsp}
                min={0.5}
                max={12}
                step={0.5}
              />
              <Stepper
                label="Cups it made"
                value={made}
                set={(n) => {
                  setMade(n);
                  setDrunk((d) => Math.min(d, n));
                }}
                min={1}
                max={8}
              />
              <Stepper label="Cups you had" value={drunk} set={setDrunk} min={0.5} max={made} step={0.5} />
            </>
          ) : preset === "custom" ? (
            <>
              <input
                aria-label="Drink name"
                placeholder="Name, like pre-workout"
                value={customName}
                maxLength={60}
                onChange={(e) => setCustomName(e.target.value)}
                className="field w-full"
              />
              <Stepper
                label="Caffeine (mg)"
                value={customMg}
                set={setCustomMg}
                min={10}
                max={600}
                step={10}
              />
              <p className="text-xs text-muted">Use the number on the label when there is one.</p>
            </>
          ) : (
            <>
              <p className="text-sm text-muted">
                {preset.serving}: about {preset.mg} mg
              </p>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm">Servings</span>
                <span className="flex gap-1.5">
                  {SIZES.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      className={chip(size === s.factor)}
                      aria-pressed={size === s.factor}
                      onClick={() => setSize(s.factor)}
                    >
                      {s.label}
                    </button>
                  ))}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm">Strength</span>
                <span className="flex gap-1.5">
                  {STRENGTHS.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      className={chip(strength === s.factor)}
                      aria-pressed={strength === s.factor}
                      onClick={() => setStrength(s.factor)}
                    >
                      {s.label}
                    </button>
                  ))}
                </span>
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          className="btn-primary min-h-12 w-full"
          onClick={() => onAdd(name, mg)}
          disabled={mg < 1}
        >
          Add {name}, about {mg} mg
        </button>
        <p className="text-xs text-muted">
          Amounts are estimates: caffeine changes with the beans, the leaves and how long it brews.{" "}
          {LIMIT_SOURCE}
        </p>
      </div>
    </Sheet>
  );
}

function Stepper({
  label,
  value,
  set,
  min,
  max,
  step = 1,
}: {
  label: string;
  value: number;
  set: (n: number) => void;
  min: number;
  max: number;
  step?: number;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm">{label}</span>
      <span className="flex items-center gap-2">
        <button
          type="button"
          className="grid h-10 w-10 place-items-center rounded-full bg-surface-2 disabled:opacity-40"
          aria-label={`Less ${label.toLowerCase()}`}
          disabled={value <= min}
          onClick={() => set(Math.max(min, Math.round((value - step) * 4) / 4))}
        >
          <Icon name="minus" size={16} />
        </button>
        <span className="w-10 text-center font-semibold tabular-nums">{value}</span>
        <button
          type="button"
          className="grid h-10 w-10 place-items-center rounded-full bg-surface-2 disabled:opacity-40"
          aria-label={`More ${label.toLowerCase()}`}
          disabled={value >= max}
          onClick={() => set(Math.min(max, Math.round((value + step) * 4) / 4))}
        >
          <Icon name="plus" size={16} />
        </button>
      </span>
    </div>
  );
}
