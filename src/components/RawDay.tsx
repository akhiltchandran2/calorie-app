"use client";

import { useEffect, useMemo, useState } from "react";
import type { DayTotals, Goals, Meal } from "@/lib/data";
import { addWater, getWater } from "@/lib/data";
import {
  CAFFEINE_LIMIT_MG,
  addCaffeine,
  getCaffeine,
  lastCaffeine,
  type CaffeineEntry,
} from "@/lib/caffeine";
import { feedback, haptic } from "@/lib/feedback";
import type { DayExtras } from "@/components/dayExtras";
import { sleepShort } from "@/lib/sleep";
import { snack } from "@/lib/snackbar";
import { fastingState, getFastingSettings, type FastingSettings } from "@/lib/fasting";
import { totals } from "@/lib/nutrition";
import type { MealScore } from "@/lib/score";
import type { MealType } from "@/components/ui/types";
import Icon from "@/components/ui/Icon";
import Sheet from "@/components/ui/Sheet";
import Avatar from "@/components/ui/Avatar";
import RatingChip from "@/components/ui/RatingChip";
import CountUp from "@/components/ui/CountUp";
import ProteinPace from "@/components/ProteinPace";
import WaterCard from "@/components/WaterCard";
import CaffeineCard from "@/components/CaffeineCard";
import { combineDrinks } from "@/lib/caffeineFood";
import ActivityCard from "@/components/ActivityCard";
import FastingCard from "@/components/FastingCard";
import MicrosCard, { lowestMicro } from "@/components/MicrosCard";
import WeeklySummary from "@/components/WeeklySummary";
import Insights from "@/components/Insights";
import PlannedMeals from "@/components/PlannedMeals";
import FitsToday from "@/components/FitsToday";

// The Raw layout (Me > Appearance > Raw): brutalist, with its structure left showing.
// Ruled grids, square blocks, heavy type and one signal colour. Built for speed:
//   1. A ruled date bar and a 7-cell week strip.
//   2. The count: kcal left as the largest thing on screen, with a 20-cell tick bar
//      (each cell 5% of the day's budget), and the two ways to log right under it.
//   3. Macros as a plain table: eaten, goal, left.
//   4. The log: a ledger of the day's meals and drinks in time order, with a total.
//   5. Trackers in a ruled 2-column grid; each opens its full card.

const TYPES: MealType[] = ["breakfast", "lunch", "dinner", "snack"];
const titleCase = (value: string) => value[0].toUpperCase() + value.slice(1);
const clock = (date: Date) => date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const keyOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

type Tracker = "water" | "caffeine" | "activity" | "fasting" | "micros" | "week" | "insights";

export default function RawDay({
  selected,
  onSelect,
  week,
  meals,
  goals,
  mealScores,
  loading,
  error,
  overIsBad,
  goalLabel,
  burnedKcal,
  streak,
  suggestedType,
  insightDays,
  avatar,
  email,
  onOpenMe,
  onOpenHistory,
  onOpenMeal,
  onSnap,
  onType,
  onAddMeal,
  onAskCoach,
  onPlanMeals,
  onLogged,
  plannedKey,
  extras,
}: {
  selected: Date;
  onSelect: (date: Date) => void;
  week: { date: string; kcal: number }[];
  meals: Meal[];
  goals: Goals;
  mealScores: Map<Meal, MealScore | null>;
  loading: boolean;
  error: string;
  overIsBad: boolean;
  goalLabel: string;
  burnedKcal: number;
  streak: number;
  suggestedType?: MealType;
  insightDays: DayTotals[];
  avatar: string | null | undefined;
  email: string;
  onOpenMe: () => void;
  onOpenHistory: () => void;
  onOpenMeal: (meal: Meal) => void;
  onSnap: (mealType?: MealType) => void;
  onType: (mealType?: MealType) => void;
  onAddMeal: () => void;
  onAskCoach: () => void;
  onPlanMeals: () => void;
  onLogged: (kcal: number) => void;
  plannedKey: number;
  extras?: DayExtras;
}) {
  const dayKey = keyOf(selected);
  const isToday = dayKey === keyOf(new Date());
  const day = totals(meals.flatMap((m) => m.meal_items));
  const left = goals.goal_kcal - day.kcal;
  const over = left < 0;
  const [tracker, setTracker] = useState<Tracker | null>(null);

  // Caffeine and water for the tiles and the timeline.
  const [caffeine, setCaffeine] = useState<{ day: string; list: CaffeineEntry[] }>({ day: "", list: [] });
  const [water, setWater] = useState<{ day: string; ml: number; goal: number } | null>(null);
  const [reloadTiles, setReloadTiles] = useState(0);
  // The last drink, so the caffeine tile can repeat it in one tap.
  const [lastDrink, setLastDrink] = useState<CaffeineEntry | null>(null);
  useEffect(() => {
    let live = true;
    lastCaffeine()
      .then((d) => live && setLastDrink(d))
      .catch(() => live && setLastDrink(null));
    return () => {
      live = false;
    };
  }, [reloadTiles]);
  const quickWater = async () => {
    feedback("pop", 8);
    try {
      const ml = await addWater(dayKey, 250);
      setWater((w) => (w ? { ...w, ml } : { day: dayKey, ml, goal: 2500 }));
    } catch {
      snack("Couldn't add water. Try again.", { kind: "info" });
    }
  };
  const quickDrink = async () => {
    if (!lastDrink) return;
    feedback("pop", 8);
    try {
      const entry = await addCaffeine(lastDrink.drink, lastDrink.mg);
      setCaffeine((c) => ({ day: dayKey, list: [...(c.day === dayKey ? c.list : []), entry] }));
      snack(`Added ${entry.drink}, ${entry.mg} mg`);
    } catch {
      snack("Couldn't add that drink. Try again.", { kind: "info" });
    }
  };
  // The fasting window, if it's switched on in Me: the tile shows where it stands.
  const [fasting, setFasting] = useState<FastingSettings | null>(null);
  useEffect(() => {
    let live = true;
    getFastingSettings()
      .then((value) => live && setFasting(value))
      .catch(() => live && setFasting(null));
    return () => {
      live = false;
    };
  }, [reloadTiles]);
  useEffect(() => {
    let live = true;
    const end = new Date(selected);
    end.setDate(end.getDate() + 1);
    getCaffeine(selected, end)
      .then((list) => live && setCaffeine({ day: dayKey, list }))
      .catch(() => live && setCaffeine({ day: dayKey, list: [] }));
    getWater(dayKey)
      .then((w) => live && setWater({ day: dayKey, ml: w.ml, goal: w.goal }))
      .catch(() => live && setWater(null));
    return () => {
      live = false;
    };
  }, [dayKey, selected, reloadTiles]);
  const micro = useMemo(() => lowestMicro(meals), [meals]);
  // Real numbers for the week and insights tiles, from the last 14 days of totals.
  const weekStats = useMemo(() => {
    const avgKcal = (rows: DayTotals[]) => {
      const logged = rows.filter((d) => d.meals > 0);
      return logged.length ? logged.reduce((n, d) => n + d.kcal, 0) / logged.length : 0;
    };
    const recent = insightDays.slice(-7);
    const loggedDays = recent.filter((d) => d.meals > 0).length;
    const avg = avgKcal(recent);
    const before = avgKcal(insightDays.slice(-14, -7));
    const trend = loggedDays >= 2 && before ? Math.round(((avg - before) / before) * 100) : null;
    return { loggedDays, avg: Math.round(avg), trend };
  }, [insightDays]);
  // The week's average matches its bars: logged days of the week shown, up to today,
  // the same way Minimal's week chart counts it.
  const weekAvg = useMemo(() => {
    const todayKey = keyOf(new Date());
    const logged = week.filter((d) => d.kcal > 0 && d.date <= todayKey);
    return logged.length ? Math.round(logged.reduce((n, d) => n + d.kcal, 0) / logged.length) : null;
  }, [week]);
  const drinks = useMemo(() => (caffeine.day === dayKey ? caffeine.list : []), [caffeine, dayKey]);
  // Meal drinks (a chai with breakfast) count toward the total; the timeline already
  // shows them inside their meal, so only card drinks get their own timeline node.
  const caffeineMg = useMemo(
    () => combineDrinks(drinks, meals).reduce((n, d) => n + d.mg, 0),
    [drinks, meals],
  );

  // The timeline: meals and drinks in time order.
  const events = useMemo(() => {
    const list: (
      { kind: "meal"; at: Date; meal: Meal } | { kind: "drink"; at: Date; drink: CaffeineEntry }
    )[] = [
      ...meals.map((meal) => ({ kind: "meal" as const, at: new Date(meal.eaten_at), meal })),
      ...drinks.map((drink) => ({ kind: "drink" as const, at: new Date(drink.taken_at), drink })),
    ];
    return list.sort((a, b) => a.at.getTime() - b.at.getTime());
  }, [meals, drinks]);
  const now = new Date();
  const nowIndex = isToday ? events.findIndex((e) => e.at > now) : -1;

  const closeTracker = () => {
    setTracker(null);
    setReloadTiles((n) => n + 1);
  };

  const cells = 20;
  const filled = Math.min(
    cells,
    Math.round((Math.min(day.kcal, goals.goal_kcal) / Math.max(1, goals.goal_kcal)) * cells),
  );
  const overCells = over ? Math.min(cells, Math.ceil((-left / Math.max(1, goals.goal_kcal)) * cells)) : 0;
  const dateLabel = selected.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const weekday = isToday ? "Today" : selected.toLocaleDateString(undefined, { weekday: "long" });

  return (
    <div className="raw-day flex flex-col gap-4 md:col-span-2">
      {/* Date bar: one ruled row of square cells. */}
      <header className="raw-box flex items-stretch">
        <button
          aria-label="Open profile"
          onClick={onOpenMe}
          type="button"
          className="raw-cell grid w-14 shrink-0 place-items-center overflow-hidden border-r border-[var(--raw-line)] text-lg font-black"
        >
          <Avatar url={avatar} initial={email.slice(0, 1).toUpperCase() || "•"} />
        </button>
        <div className="min-w-0 flex-1 px-3 py-2">
          <h1 className="truncate text-2xl font-black leading-none tracking-tight">{weekday}</h1>
          <p className="raw-mono mt-1 flex items-center gap-1 text-xs">
            <span className="truncate">{dateLabel}</span>
            {streak > 0 && (
              // Compact so the header fits beside its buttons; tap for the full streak.
              <button
                type="button"
                onClick={extras?.onStreak}
                aria-label={extras?.streakText ?? `${streak} day streak`}
                className="inline-flex shrink-0 items-center gap-0.5 tabular-nums"
              >
                <span aria-hidden>·</span>
                <Icon name="flame" size={12} filled className="ml-0.5" />
                {streak}
              </button>
            )}
          </p>
        </div>
        {extras?.healthLinked && (
          // Runs the Apple Health shortcut; Activity reloads when the app comes back.
          <a
            href={extras.syncHref}
            aria-label="Sync Apple Health now"
            onClick={() => haptic()}
            className="raw-cell grid w-12 shrink-0 place-items-center border-l border-[var(--raw-line)]"
          >
            <Icon name="refresh" size={22} />
          </a>
        )}
        <button
          aria-label="Ask coach"
          onClick={onAskCoach}
          type="button"
          className="raw-cell grid w-14 shrink-0 place-items-center border-l border-[var(--raw-line)]"
        >
          <Icon name="sparkle" size={22} />
        </button>
        <button
          aria-label="Browse history"
          onClick={onOpenHistory}
          type="button"
          className="raw-cell grid w-14 shrink-0 place-items-center border-l border-[var(--raw-line)]"
        >
          <Icon name="calendar" size={22} />
        </button>
      </header>

      {/* Week strip: 7 ruled cells, the chosen day inverted. */}
      <nav aria-label="Choose a day" className="raw-box flex items-stretch">
        <button
          type="button"
          className="raw-cell grid w-11 shrink-0 place-items-center border-r border-[var(--raw-line)] disabled:opacity-30"
          aria-label="Previous week"
          onClick={() => {
            const d = new Date(selected);
            d.setDate(d.getDate() - 7);
            onSelect(d);
          }}
        >
          <Icon name="chevron" className="rotate-180" size={18} />
        </button>
        <div className="grid flex-1 grid-cols-7">
          {week.map((w, i) => {
            const date = new Date(`${w.date}T12:00`);
            const future = date > new Date() && w.date !== keyOf(new Date());
            const on = w.date === dayKey;
            const pct = Math.min(1, w.kcal / Math.max(1, goals.goal_kcal));
            const overDay = w.kcal > goals.goal_kcal;
            return (
              <button
                key={w.date}
                type="button"
                disabled={future}
                aria-pressed={on}
                aria-label={`${date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}, ${Math.round(w.kcal)} kcal`}
                onClick={() => onSelect(date)}
                className={`relative flex min-h-16 flex-col items-center justify-center gap-0.5 disabled:opacity-30 ${
                  i > 0 ? "border-l border-[var(--raw-line)]" : ""
                } ${on ? "bg-[var(--foreground)] text-[var(--background)]" : ""}`}
              >
                <span className="raw-mono text-xs">
                  {date.toLocaleDateString(undefined, { weekday: "narrow" })}
                </span>
                <span className="text-lg font-black tabular-nums leading-none">{date.getDate()}</span>
                {/* How full the day was, as a bar along the bottom edge. */}
                <span
                  aria-hidden
                  className="absolute bottom-0 left-0 h-1"
                  style={{
                    width: `${pct * 100}%`,
                    background: overDay ? "var(--danger)" : on ? "var(--accent)" : "currentColor",
                  }}
                />
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="raw-cell grid w-11 shrink-0 place-items-center border-l border-[var(--raw-line)] disabled:opacity-30"
          aria-label="Next week"
          disabled={isToday || week.some((w) => w.date === keyOf(new Date()))}
          onClick={() => {
            const d = new Date(selected);
            d.setDate(d.getDate() + 7);
            const today = new Date();
            onSelect(d > today ? today : d);
          }}
        >
          <Icon name="chevron-right" size={18} />
        </button>
      </nav>

      {error && (
        <p role="alert" className="raw-box border-[var(--danger)] p-4 text-sm font-semibold text-danger">
          {error}
        </p>
      )}

      {/* The count. */}
      <section className="raw-box" aria-label="Calories">
        <dl className="raw-mono grid grid-cols-3 border-b border-[var(--raw-line)] text-sm">
          <div className="px-3 py-2">
            <dt className="text-muted">{goalLabel}</dt>
            <dd className="font-bold tabular-nums">{goals.goal_kcal.toLocaleString()}</dd>
          </div>
          <div className="border-l border-[var(--raw-line)] px-3 py-2">
            <dt className="text-muted">Eaten</dt>
            <dd className="font-bold tabular-nums">{Math.round(day.kcal).toLocaleString()}</dd>
          </div>
          <div className="border-l border-[var(--raw-line)] px-3 py-2">
            <dt className="text-muted">Burned</dt>
            <dd className="font-bold tabular-nums">
              {burnedKcal > 0 ? Math.round(burnedKcal).toLocaleString() : "–"}
            </dd>
          </div>
        </dl>
        <div
          className={`flex items-end justify-between gap-3 px-3 pb-2 pt-3 ${over && overIsBad ? "text-danger" : ""}`}
        >
          <span className="raw-hero font-black leading-[0.85] tracking-tighter tabular-nums">
            {loading ? "…" : <CountUp value={Math.abs(left)} />}
          </span>
          <span className="pb-2 text-right text-lg font-black leading-tight">
            kcal
            <br />
            {over ? "over" : "left"}
          </span>
        </div>
        {/* 20 ticks, each 5% of the day's budget. */}
        <div
          className="grid grid-cols-[repeat(20,minmax(0,1fr))] gap-[3px] px-3 pb-3"
          role="img"
          aria-label={
            over
              ? `${Math.round(day.kcal)} of ${goals.goal_kcal} kcal eaten, ${Math.round(-left)} over`
              : `${Math.round(day.kcal)} of ${goals.goal_kcal} kcal eaten`
          }
        >
          {Array.from({ length: cells }, (_, i) => (
            <span
              key={i}
              className={`h-3 ${i < overCells ? "raw-hatch" : ""}`}
              style={{
                background: i < overCells ? undefined : i < filled ? "var(--foreground)" : "var(--surface-2)",
              }}
            />
          ))}
        </div>
        {/* The two ways to log, under the number they change. */}
        <div className="grid grid-cols-[2fr_1fr] border-t border-[var(--raw-line)]">
          <button
            type="button"
            onClick={() => onSnap(isToday ? suggestedType : undefined)}
            className="raw-action inline-flex min-h-16 items-center justify-center gap-2 text-lg font-black"
          >
            <Icon name="camera" size={24} />
            {isToday && suggestedType ? `Snap ${suggestedType}` : "Snap a meal"}
          </button>
          <button
            type="button"
            onClick={() => onType(isToday ? suggestedType : undefined)}
            className="raw-cell inline-flex min-h-16 items-center justify-center gap-2 border-l border-[var(--raw-line)] text-lg font-black"
          >
            <Icon name="pencil" size={22} />
            Type
          </button>
        </div>
      </section>

      {/* Macros as a table. */}
      <section className="raw-box" aria-label="Macros">
        <table className="w-full text-left">
          <thead className="raw-mono text-xs text-muted">
            <tr className="border-b border-[var(--raw-line)]">
              <th className="px-3 py-2 font-normal">Macro</th>
              <th className="px-2 py-2 text-right font-normal">Eaten</th>
              <th className="px-2 py-2 text-right font-normal">Goal</th>
              <th className="px-3 py-2 text-right font-normal">Left</th>
            </tr>
          </thead>
          <tbody>
            {[
              { label: "Protein", value: day.protein_g, goal: goals.goal_protein_g },
              { label: "Carbs", value: day.carbs_g, goal: goals.goal_carbs_g },
              { label: "Fat", value: day.fat_g, goal: goals.goal_fat_g },
            ].map((m, i) => {
              const pct = Math.min(1, m.value / Math.max(1, m.goal));
              const rest = Math.round(m.goal - m.value);
              return (
                <tr
                  key={m.label}
                  className={`relative ${i > 0 ? "border-t border-[var(--raw-line)]" : ""}`}
                  aria-label={`${m.label}: ${Math.round(m.value)} of ${m.goal} g`}
                >
                  <th scope="row" className="px-3 py-3 font-black">
                    {m.label}
                    {/* How far along, as a bar under the name. */}
                    <span aria-hidden className="mt-1 block h-1.5 w-full bg-[var(--surface-2)]">
                      <span
                        className="block h-full bg-[var(--foreground)]"
                        style={{ width: `${pct * 100}%` }}
                      />
                    </span>
                  </th>
                  <td className="px-2 py-3 text-right text-xl font-black tabular-nums">
                    {Math.round(m.value)}
                  </td>
                  <td className="raw-mono px-2 py-3 text-right tabular-nums text-muted">{m.goal}</td>
                  <td
                    className={`raw-mono px-3 py-3 text-right font-bold tabular-nums ${rest < 0 ? "text-danger" : ""}`}
                  >
                    {rest < 0 ? `+${-rest}` : rest}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      {isToday && <ProteinPace eaten={day.protein_g} goal={goals.goal_protein_g} />}

      {/* The log: a ledger in time order, with a total. */}
      <section className="raw-box" aria-label="Your day">
        <div className="flex items-center justify-between border-b border-[var(--raw-line)] pl-3">
          <h2 className="text-lg font-black">Log</h2>
          <span className="raw-mono ml-auto px-3 text-sm text-muted">
            {loading ? "…" : `${events.length} ${events.length === 1 ? "entry" : "entries"}`}
          </span>
          <button
            type="button"
            onClick={onAddMeal}
            aria-label="Add a meal"
            className="raw-cell grid size-12 place-items-center border-l border-[var(--raw-line)]"
          >
            <Icon name="plus" size={22} />
          </button>
        </div>
        {extras && extras.repeatable.length > 0 && (
          <div
            className="flex flex-wrap gap-2 border-b border-[var(--raw-line)] p-3"
            aria-label="Same as yesterday"
          >
            {extras.repeatable.map(({ type, group, kcal }) => (
              <button
                key={type}
                type="button"
                disabled={extras.repeating !== null}
                onClick={() => extras.onRepeat(type, group)}
                className="chip inline-flex items-center gap-1.5 normal-case"
              >
                <Icon name="refresh" size={16} />
                {extras.repeating === type ? "Logging…" : `Same ${type} as yesterday`}
                <span className="raw-mono tabular-nums text-muted">{Math.round(kcal)}</span>
              </button>
            ))}
          </div>
        )}
        {loading ? (
          <div className="raw-hatch h-32 opacity-40" aria-busy />
        ) : events.length === 0 ? (
          <p className="px-3 py-6 text-base">
            Nothing logged on this day.
            {isToday && <span className="text-muted"> Snap or type your first meal above.</span>}
          </p>
        ) : (
          <ol>
            {events.map((e, i) => (
              <li key={e.kind === "meal" ? e.meal.id : e.drink.id}>
                {i === nowIndex && <NowRule />}
                {e.kind === "meal" ? (
                  <LedgerMeal
                    meal={e.meal}
                    score={mealScores.get(e.meal)}
                    onOpen={() => onOpenMeal(e.meal)}
                    first={i === 0 && i !== nowIndex}
                  />
                ) : (
                  <LedgerDrink
                    drink={e.drink}
                    onOpen={() => setTracker("caffeine")}
                    first={i === 0 && i !== nowIndex}
                  />
                )}
              </li>
            ))}
            {isToday && nowIndex === -1 && (
              <li>
                <NowRule />
              </li>
            )}
          </ol>
        )}
        {!loading && meals.length > 0 && (
          <p className="flex items-baseline justify-between border-t border-[var(--raw-line)] px-3 py-3">
            <span className="raw-mono text-sm">Total</span>
            <span className="text-xl font-black tabular-nums">
              {Math.round(day.kcal).toLocaleString()} kcal
            </span>
          </p>
        )}
      </section>

      {/* Trackers: a ruled 2-column grid. */}
      <section aria-label="Trackers">
        <h2 className="mb-2 text-lg font-black">Trackers</h2>
        <div className="grid grid-cols-2 gap-px border border-[var(--raw-line)] bg-[var(--raw-line)]">
          <Cell
            label="Water"
            icon="water"
            value={
              water && water.day === dayKey
                ? `${(water.ml / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} L`
                : "–"
            }
            detail={
              water && water.day === dayKey
                ? `of ${(water.goal / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} L`
                : "Add a glass"
            }
            pct={water && water.day === dayKey ? water.ml / Math.max(1, water.goal) : 0}
            onOpen={() => setTracker("water")}
            quick={
              isToday ? { label: "Add a 250 ml glass of water", onClick: () => void quickWater() } : undefined
            }
          />
          <Cell
            label="Caffeine"
            icon="flash"
            value={`${caffeineMg} mg`}
            detail={caffeineMg > CAFFEINE_LIMIT_MG ? "Over the limit" : `of ${CAFFEINE_LIMIT_MG} mg`}
            pct={caffeineMg / CAFFEINE_LIMIT_MG}
            warn={caffeineMg > CAFFEINE_LIMIT_MG}
            onOpen={() => setTracker("caffeine")}
            quick={
              isToday && lastDrink
                ? {
                    label: `Add ${lastDrink.drink} again, ${lastDrink.mg} mg`,
                    onClick: () => void quickDrink(),
                  }
                : undefined
            }
          />
          <Cell
            label="Activity"
            icon="flame"
            value={burnedKcal > 0 ? `${Math.round(burnedKcal)}` : "–"}
            detail={activityDetail(burnedKcal, extras?.sleepMin ?? null)}
            onOpen={() => setTracker("activity")}
          />
          {isToday && fasting?.fasting_enabled ? (
            <FastingCell settings={fasting} onOpen={() => setTracker("fasting")} />
          ) : (
            <Cell
              label="Vitamins"
              icon="shield"
              value={micro ? `${micro.pct}%` : "–"}
              detail={micro ? `${micro.label}, lowest so far` : "Iron, calcium and more"}
              onOpen={() => setTracker("micros")}
            />
          )}
          {isToday && fasting?.fasting_enabled && (
            <Cell
              label="Vitamins"
              icon="shield"
              value={micro ? `${micro.pct}%` : "–"}
              detail={micro ? `${micro.label}, lowest so far` : "Iron, calcium and more"}
              onOpen={() => setTracker("micros")}
            />
          )}
          <Cell
            label="This week"
            icon="bars"
            value={weekAvg !== null ? weekAvg.toLocaleString() : "–"}
            detail={weekAvg !== null ? "avg kcal a day" : "No days logged yet"}
            onOpen={() => setTracker("week")}
          />
          <Cell
            label="Insights"
            icon="sparkle"
            value={
              weekStats.trend === null
                ? "–"
                : `${weekStats.trend > 0 ? "+" : weekStats.trend < 0 ? "−" : ""}${Math.abs(weekStats.trend)}%`
            }
            detail={weekStats.trend === null ? "After 2 logged days" : "kcal vs last week"}
            onOpen={() => setTracker("insights")}
          />
          {/* Keep the grid even when the fasting cell adds one. */}
          {isToday && fasting?.fasting_enabled && <span className="bg-[var(--surface)]" aria-hidden />}
        </div>
      </section>

      {isToday && !loading && (
        <FitsToday
          kcalLeft={left}
          proteinLeft={goals.goal_protein_g - day.protein_g}
          mealType={suggestedType}
          onLogged={onLogged}
        />
      )}
      <PlannedMeals key={`planned-${dayKey}-${plannedKey}`} day={dayKey} onLogged={onLogged} />

      <div className="raw-box grid grid-cols-2">
        <button
          type="button"
          onClick={onAskCoach}
          className="raw-cell inline-flex min-h-14 items-center justify-center gap-2 font-black"
        >
          <Icon name="sparkle" size={20} />
          Ask coach
        </button>
        <button
          type="button"
          onClick={onPlanMeals}
          className="raw-cell inline-flex min-h-14 items-center justify-center gap-2 border-l border-[var(--raw-line)] font-black"
        >
          <Icon name="calendar" size={20} />
          Plan meals
        </button>
      </div>

      <Sheet
        open={tracker !== null}
        onClose={closeTracker}
        title={
          tracker === "water"
            ? "Water"
            : tracker === "caffeine"
              ? "Caffeine"
              : tracker === "activity"
                ? "Activity"
                : tracker === "fasting"
                  ? "Fasting"
                  : tracker === "micros"
                    ? "Vitamins and minerals"
                    : tracker === "week"
                      ? "This week"
                      : "Insights"
        }
      >
        <div className="max-h-[75vh] overflow-y-auto pb-2">
          {tracker === "water" && <WaterCard day={dayKey} hideLabel />}
          {tracker === "caffeine" && (
            <CaffeineCard day={dayKey} start={selected} isToday={isToday} hideLabel meals={meals} />
          )}
          {tracker === "activity" && <ActivityCard day={dayKey} start={selected} />}
          {tracker === "fasting" && <FastingCard />}
          {tracker === "micros" && (
            <>
              <MicrosCard meals={meals} />
              {!micro && (
                <p className="py-6 text-center text-sm text-muted">
                  Iron, calcium, folate and B12 show here once foods with that data are logged.
                </p>
              )}
            </>
          )}
          {tracker === "week" && (
            <WeeklySummary
              goals={goals}
              onSelectDay={(date) => {
                closeTracker();
                onSelect(date);
              }}
            />
          )}
          {tracker === "insights" &&
            (insightDays.slice(-7).filter((d) => d.meals > 0).length >= 2 ? (
              <Insights days={insightDays} goals={goals} />
            ) : (
              // Insights needs a couple of logged days; say so rather than open an empty sheet.
              <p className="py-6 text-center text-sm text-muted">
                Trends show here once you&apos;ve logged meals on at least 2 days this week.
              </p>
            ))}
        </div>
      </Sheet>
    </div>
  );
}

function NowRule() {
  return (
    <p className="raw-mono flex items-center gap-2 border-t border-dashed border-[var(--raw-control)] px-3 py-1.5 text-xs font-bold">
      <span aria-hidden className="size-2 bg-[var(--accent)] ring-1 ring-[var(--raw-control)]" />
      Now {clock(new Date())}
    </p>
  );
}

function LedgerMeal({
  meal,
  score,
  onOpen,
  first,
}: {
  meal: Meal;
  score?: MealScore | null;
  onOpen: () => void;
  first: boolean;
}) {
  const t = totals(meal.meal_items);
  const name = meal.title || meal.meal_items.map((i) => i.name).join(", ") || "Meal";
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`flex w-full items-start gap-3 px-3 py-3 text-left active:bg-[var(--surface-2)] ${first ? "" : "border-t border-[var(--raw-line)]"}`}
    >
      <span className="raw-mono w-14 shrink-0 pt-0.5 text-sm tabular-nums">
        {clock(new Date(meal.eaten_at))}
      </span>
      <span className="min-w-0 flex-1">
        <span className="raw-mono flex items-center gap-1.5 text-xs">
          <span aria-hidden className="size-2.5" style={{ background: `var(--meal-${meal.meal_type})` }} />
          {titleCase(meal.meal_type)}
        </span>
        <span className="line-clamp-2 text-base font-black leading-snug">{name}</span>
        <span className="raw-mono text-xs text-muted tabular-nums">
          P {Math.round(t.protein_g)} · C {Math.round(t.carbs_g)} · F {Math.round(t.fat_g)}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <span className="text-xl font-black tabular-nums leading-none">{Math.round(t.kcal)}</span>
        {score && <RatingChip rating={score} />}
      </span>
    </button>
  );
}

function LedgerDrink({ drink, onOpen, first }: { drink: CaffeineEntry; onOpen: () => void; first: boolean }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${drink.drink}, ${drink.mg} mg caffeine at ${clock(new Date(drink.taken_at))}`}
      className={`flex min-h-12 w-full items-center gap-3 px-3 text-left text-sm ${first ? "" : "border-t border-[var(--raw-line)]"}`}
    >
      <span className="raw-mono w-14 shrink-0 tabular-nums">{clock(new Date(drink.taken_at))}</span>
      <Icon name="flash" size={16} />
      <span className="min-w-0 flex-1 truncate font-bold">{drink.drink}</span>
      <span className="raw-mono font-bold tabular-nums">{drink.mg} mg</span>
    </button>
  );
}

function Cell({
  label,
  icon,
  value,
  detail,
  pct,
  warn,
  onOpen,
  quick,
}: {
  label: string;
  icon: string;
  value: string;
  detail: string;
  pct?: number;
  warn?: boolean;
  onOpen: () => void;
  // A one-tap action on the cell itself, like adding a glass of water.
  quick?: { label: string; onClick: () => void };
}) {
  return (
    <div className={`relative ${warn ? "bg-[var(--danger)] text-white" : "bg-[var(--surface)]"}`}>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-28 w-full flex-col gap-1 p-3 text-left"
        aria-label={`${label}: ${value}, ${detail}. Open`}
      >
        <span className={`raw-mono flex items-center gap-1.5 text-xs ${warn ? "" : "text-muted"}`}>
          <Icon name={(warn ? "warning" : icon) as never} size={14} />
          {label}
        </span>
        <span className="text-2xl font-black tabular-nums leading-tight">{value}</span>
        <span className={`text-xs ${warn ? "font-bold" : "text-muted"}`}>{detail}</span>
        {pct !== undefined && (
          <span className="mt-auto h-1.5 w-full bg-[var(--surface-2)]" aria-hidden>
            <span
              className="block h-full"
              style={{ width: `${Math.min(1, pct) * 100}%`, background: warn ? "#fff" : "var(--foreground)" }}
            />
          </span>
        )}
      </button>
      {quick && (
        <button
          type="button"
          onClick={quick.onClick}
          aria-label={quick.label}
          className="absolute right-0 top-0 grid size-11 place-items-center border-b border-l border-[var(--raw-line)] bg-[var(--accent)] text-[#0a0a0a]"
        >
          <Icon name="plus" size={18} />
        </button>
      )}
    </div>
  );
}

// Where the fasting window stands right now: time left to fast, or until eating ends.
function FastingCell({ settings, onOpen }: { settings: FastingSettings; onOpen: () => void }) {
  const now = new Date();
  const state = fastingState(now, settings.eating_start, settings.eating_end);
  const minutes = Math.max(0, Math.ceil((state.endsAt.getTime() - now.getTime()) / 60_000));
  return (
    <Cell
      label="Fasting"
      icon="timer"
      value={`${Math.floor(minutes / 60)} h ${minutes % 60} m`}
      detail={state.phase === "eating" ? "left to eat" : "left to fast"}
      pct={state.progress}
      onOpen={onOpen}
    />
  );
}

// The Activity tile's small line: what was burned, and last night's sleep when Health sent it.
function activityDetail(burned: number, sleepMin: number | null) {
  const slept = sleepMin ? `slept ${sleepShort(sleepMin)}` : "";
  if (burned > 0) return slept ? `kcal burned · ${slept}` : "kcal burned";
  return sleepMin ? `Slept ${sleepShort(sleepMin)}` : "From Apple Health";
}
