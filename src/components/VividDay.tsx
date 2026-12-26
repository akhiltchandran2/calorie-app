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
import { feedback, haptic, play } from "@/lib/feedback";
import { snack } from "@/lib/snackbar";
import { fastingState, getFastingSettings, type FastingSettings } from "@/lib/fasting";
import { totals } from "@/lib/nutrition";
import type { MealScore } from "@/lib/score";
import type { MealType } from "@/components/ui/types";
import Icon from "@/components/ui/Icon";
import Sheet from "@/components/ui/Sheet";
import Avatar from "@/components/ui/Avatar";
import RatingChip from "@/components/ui/RatingChip";
import CountUp, { useCountUp } from "@/components/ui/CountUp";
import Skeleton from "@/components/ui/Skeleton";
import MealPhoto from "@/components/ui/MealPhoto";
import { rateMeal } from "@/lib/rating";
import type { DayExtras } from "@/components/dayExtras";
import { sleepShort } from "@/lib/sleep";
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

// The Vivid layout (Me > Appearance > Vivid): bright and friendly, built from cards.
//   1. A round avatar and add button, then a two-tone heading: the day in ink, what's
//      left in soft grey.
//   2. Day pills for the week.
//   3. The calories card: eaten as a big light number over the target, a segmented tick
//      bar, the three macros, and the two ways to log right under it.
//   4. Two filled cards: a ring for what's left (deep green) and protein (orange).
//   5. The week as bars: past days striped, the chosen day solid.
//   6. Meals as cards, each with a stacked macro bar; drinks as small pills.
//   7. Trackers as rounded tiles, a few of them filled in colour.

const titleCase = (value: string) => value[0].toUpperCase() + value.slice(1);
const clock = (date: Date) => date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const keyOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

type Tracker = "water" | "caffeine" | "activity" | "fasting" | "micros" | "week" | "insights";

export default function VividDay({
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

  const ticks = 32;
  const overTicks = over ? Math.min(ticks, Math.ceil((-left / Math.max(1, goals.goal_kcal)) * ticks)) : 0;
  const weekday = isToday ? "Today" : selected.toLocaleDateString(undefined, { weekday: "long" });
  const dateLong = selected.toLocaleDateString(undefined, { day: "numeric", month: "long" });
  const badOver = over && overIsBad;
  const weekMax = Math.max(goals.goal_kcal, ...week.map((w) => w.kcal), 1);
  const snapLabel = isToday && suggestedType ? `Snap ${suggestedType}` : "Snap a meal";
  // The tick bar fills as the number counts up, and pops when a meal is logged.
  const shownKcal = useCountUp(loading ? 0 : day.kcal);
  const shownFilled = Math.min(
    ticks,
    Math.round(Math.min(1, shownKcal / Math.max(1, goals.goal_kcal)) * ticks),
  );
  const [popped, setPopped] = useState(false);
  const celebrate = extras?.celebrate ?? 0;
  useEffect(() => {
    if (!celebrate) return;
    const on = window.setTimeout(() => setPopped(true), 0);
    const off = window.setTimeout(() => setPopped(false), 650);
    return () => {
      window.clearTimeout(on);
      window.clearTimeout(off);
    };
  }, [celebrate]);
  const [moreNutrients, setMoreNutrients] = useState(false);
  const pick = (date: Date) => {
    feedback("tap");
    onSelect(date);
  };
  const dayRating = useMemo(
    () =>
      meals.length
        ? rateMeal(
            meals.flatMap((m) => m.meal_items),
            goals,
            "day",
          )
        : null,
    [meals, goals],
  );

  return (
    <div className="vivid-day flex flex-col gap-4 md:col-span-2">
      <header className="flex items-center gap-2">
        <button
          aria-label="Open profile"
          onClick={onOpenMe}
          type="button"
          className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-[var(--surface)] text-lg font-semibold"
        >
          <Avatar url={avatar} initial={email.slice(0, 1).toUpperCase() || "•"} />
        </button>
        <button
          aria-label={snapLabel}
          onClick={() => onSnap(isToday ? suggestedType : undefined)}
          type="button"
          className="-ml-4 grid size-12 shrink-0 place-items-center rounded-full bg-[var(--surface)] ring-4 ring-[var(--background)]"
        >
          <Icon name="plus" size={22} />
        </button>
        <span className="flex-1" />
        {extras?.healthLinked && (
          // Runs the Apple Health shortcut; Activity reloads when the app comes back.
          <a
            href={extras.syncHref}
            aria-label="Sync Apple Health now"
            onClick={() => haptic()}
            className="grid size-12 place-items-center rounded-full bg-[var(--surface)]"
          >
            <Icon name="refresh" size={22} />
          </a>
        )}
        <button
          aria-label="Ask coach"
          onClick={onAskCoach}
          type="button"
          className="grid size-12 place-items-center rounded-full bg-[var(--surface)]"
        >
          <Icon name="sparkle" size={22} />
        </button>
        <button
          aria-label="Browse history"
          onClick={onOpenHistory}
          type="button"
          className="grid size-12 place-items-center rounded-full bg-[var(--surface)]"
        >
          <Icon name="calendar" size={22} />
        </button>
      </header>

      {/* Two-tone heading: the day, then where it stands. */}
      <div className="px-1">
        <h1 className="text-[2.4rem] font-semibold leading-[1.05] tracking-tight">
          {weekday}
          <br />
          {dateLong}
        </h1>
        <p
          className={`text-[2.4rem] font-semibold leading-[1.05] tracking-tight ${badOver ? "text-danger" : "text-[var(--vivid-soft)]"}`}
        >
          {loading
            ? "…"
            : day.kcal === 0 && isToday
              ? "Fresh start"
              : `${Math.round(Math.abs(left)).toLocaleString()} kcal ${over ? "over" : "to go"}`}
        </p>
        {streak > 0 && (
          <button
            type="button"
            onClick={extras?.onStreak}
            aria-label={extras?.streakText ?? `${streak} day streak`}
            className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[var(--surface)] px-3 text-sm font-semibold"
          >
            <Icon name="flame" size={16} filled className="text-[var(--vivid-orange-text)]" />
            {streak}-day streak
            {(extras?.freezesUsed ?? 0) > 0 && (
              <>
                <Icon name="snowflake" size={14} className="ml-1 text-sky-500" />
                {extras?.freezesUsed}
              </>
            )}
          </button>
        )}
      </div>

      {/* Day pills. */}
      <nav aria-label="Choose a day" className="flex items-center gap-1.5">
        <button
          type="button"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--surface)] disabled:opacity-30"
          aria-label="Previous week"
          onClick={() => {
            const d = new Date(selected);
            d.setDate(d.getDate() - 7);
            onSelect(d);
          }}
        >
          <Icon name="chevron" className="rotate-180" size={16} />
        </button>
        <div className="grid flex-1 grid-cols-7 gap-1">
          {week.map((w) => {
            const date = new Date(`${w.date}T12:00`);
            const future = date > new Date() && w.date !== keyOf(new Date());
            const on = w.date === dayKey;
            const overDay = w.kcal > goals.goal_kcal;
            return (
              <button
                key={w.date}
                type="button"
                disabled={future}
                aria-pressed={on}
                aria-label={`${date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}, ${Math.round(w.kcal)} kcal`}
                onClick={() => pick(date)}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-full disabled:opacity-35 ${
                  on ? "bg-[var(--foreground)] text-[var(--background)]" : "bg-[var(--surface)]"
                }`}
              >
                <span className={`text-[11px] ${on ? "" : "text-muted"}`}>
                  {date.toLocaleDateString(undefined, { weekday: "narrow" })}
                </span>
                <span className="text-base font-semibold tabular-nums leading-none">{date.getDate()}</span>
                <span
                  aria-hidden
                  className="size-1.5 rounded-full"
                  style={{
                    background:
                      w.kcal <= 0 ? "transparent" : overDay ? "var(--danger)" : "var(--vivid-orange)",
                  }}
                />
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--surface)] disabled:opacity-30"
          aria-label="Next week"
          disabled={isToday || week.some((w) => w.date === keyOf(new Date()))}
          onClick={() => {
            const d = new Date(selected);
            d.setDate(d.getDate() + 7);
            const today = new Date();
            onSelect(d > today ? today : d);
          }}
        >
          <Icon name="chevron-right" size={16} />
        </button>
      </nav>

      {error && !loading ? (
        // A failed load must not look like an empty day.
        <section className="vivid-card flex flex-col items-center gap-3 p-6 text-center" role="alert">
          <Icon name="warning" size={32} className="text-muted" />
          <p className="font-semibold">Couldn&apos;t load this day</p>
          <p className="text-sm text-muted">Check your connection, then try again.</p>
          <button
            type="button"
            onClick={extras?.onRetry}
            className="min-h-11 rounded-full bg-[var(--foreground)] px-6 text-sm font-semibold text-[var(--background)]"
          >
            Retry
          </button>
        </section>
      ) : null}

      {/* Everything below the day pills fades up in turn when a day opens. */}
      {error && !loading ? null : (
        <div key={dayKey} className="appear flex flex-col gap-4">
          {/* Calories. */}
          <section className={`vivid-card p-5 ${popped ? "ring-pop" : ""}`} aria-label="Calories">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">Calories</h2>
              <span className="text-sm text-muted">
                {goalLabel} {goals.goal_kcal.toLocaleString()}
              </span>
            </div>
            <p className="mt-1 flex items-baseline gap-2">
              <span
                className="vivid-num text-[64px] leading-none"
                style={{ color: badOver ? "var(--danger)" : "var(--vivid-orange-text)" }}
              >
                {loading ? (
                  <Skeleton className="inline-block h-14 w-40 rounded-2xl align-middle" />
                ) : (
                  <CountUp value={Math.round(day.kcal)} />
                )}
              </span>
              <span className="text-base text-muted tabular-nums">
                /{goals.goal_kcal.toLocaleString()} kcal
              </span>
            </p>
            <div
              className="mt-4 flex h-11 items-stretch gap-[3px]"
              role="img"
              aria-label={
                over
                  ? `${Math.round(day.kcal)} of ${goals.goal_kcal} kcal eaten, ${Math.round(-left)} over`
                  : `${Math.round(day.kcal)} of ${goals.goal_kcal} kcal eaten`
              }
            >
              {Array.from({ length: ticks }, (_, i) => {
                const isOver = over && i >= ticks - overTicks;
                return (
                  <span
                    key={i}
                    className="flex-1 rounded-full"
                    style={{
                      background: isOver
                        ? "var(--danger)"
                        : i < shownFilled
                          ? "var(--vivid-orange)"
                          : "var(--vivid-track)",
                    }}
                  />
                );
              })}
            </div>
            <dl className="mt-4 grid grid-cols-3 gap-2">
              {[
                { label: "Protein", value: day.protein_g, delay: 90 },
                { label: "Carbs", value: day.carbs_g, delay: 160 },
                { label: "Fat", value: day.fat_g, delay: 230 },
              ].map((m) => (
                <div key={m.label}>
                  <dd className="text-xl font-semibold tabular-nums">
                    <CountUp value={Math.round(m.value)} delay={m.delay} /> g
                  </dd>
                  <dt className="text-sm text-muted">{m.label}</dt>
                </div>
              ))}
            </dl>
            <button
              type="button"
              aria-expanded={moreNutrients}
              onClick={() => {
                play("toggle");
                setMoreNutrients((v) => !v);
              }}
              className="mt-3 flex min-h-9 w-full items-center gap-2 text-sm font-semibold text-muted"
            >
              <span className="flex-1 text-left">More nutrients</span>
              <Icon
                name="chevron-down"
                size={18}
                className={`transition-transform ${moreNutrients ? "rotate-180" : ""}`}
              />
            </button>
            {moreNutrients && (
              <dl className="fade-up grid grid-cols-3 gap-2 pt-1 text-sm tabular-nums">
                {[
                  { label: "Fibre", value: `${Math.round(day.fiber_g)} g` },
                  { label: "Sugar", value: `${Math.round(day.sugar_g)} g` },
                  { label: "Sodium", value: `${Math.round(day.sodium_mg).toLocaleString()} mg` },
                ].map((n) => (
                  <div key={n.label}>
                    <dd className="font-semibold">{n.value}</dd>
                    <dt className="text-muted">{n.label}</dt>
                  </div>
                ))}
              </dl>
            )}
            {/* The two ways to log, under the number they change. */}
            <div className="mt-5 grid grid-cols-[1fr_auto] gap-2">
              <button
                type="button"
                onClick={() => onSnap(isToday ? suggestedType : undefined)}
                className="flex h-14 items-center justify-between gap-2 rounded-full bg-[var(--foreground)] pl-5 pr-1.5 text-base font-semibold text-[var(--background)]"
              >
                <span className="truncate">{snapLabel}</span>
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--vivid-lime)] text-[#151515]">
                  <Icon name="camera" size={22} />
                </span>
              </button>
              <button
                type="button"
                onClick={() => onType(isToday ? suggestedType : undefined)}
                className="inline-flex h-14 items-center gap-2 rounded-full bg-[var(--surface-2)] px-5 text-base font-semibold"
              >
                <Icon name="pencil" size={20} />
                Type
              </button>
            </div>
          </section>

          {/* Two filled cards: what's left, and protein. */}
          <div className="grid grid-cols-2 gap-3">
            <LeftRing
              left={left}
              goal={goals.goal_kcal}
              burned={burnedKcal}
              eaten={day.kcal}
              loading={loading}
            />
            <section className="vivid-orange flex flex-col rounded-[28px] p-4" aria-label="Protein">
              <h2 className="text-base font-semibold">Protein</h2>
              <p className="mt-auto pt-6">
                <span className="vivid-num text-5xl leading-none">
                  <CountUp value={Math.round(day.protein_g)} delay={90} />
                </span>
                <span className="text-sm font-semibold"> /{goals.goal_protein_g} g</span>
              </p>
              <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-black/10" aria-hidden>
                <span
                  className="h-full rounded-full bg-[#151515] transition-[width] duration-700 motion-reduce:transition-none"
                  style={{
                    width: `${Math.min(1, day.protein_g / Math.max(1, goals.goal_protein_g)) * 100}%`,
                  }}
                />
                <span className="vivid-stripe-ink h-full flex-1" />
              </div>
              <p className="mt-2 text-sm font-semibold">
                {day.protein_g >= goals.goal_protein_g
                  ? "Goal met"
                  : `${Math.round(goals.goal_protein_g - day.protein_g)} g to go`}
              </p>
            </section>
          </div>
          {isToday && <ProteinPace eaten={day.protein_g} goal={goals.goal_protein_g} />}

          {/* The week as bars: past days striped, the chosen day solid. */}
          <section className="vivid-card p-5" aria-label="This week">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-semibold">This week</h2>
              <button
                type="button"
                onClick={() => setTracker("week")}
                className="text-sm font-semibold text-muted"
              >
                {weekAvg !== null ? `Avg ${weekAvg.toLocaleString()} kcal` : "Details"}
              </button>
            </div>
            <div className="mt-4 grid h-36 grid-cols-7 items-end gap-2">
              {week.map((w) => {
                const date = new Date(`${w.date}T12:00`);
                const on = w.date === dayKey;
                const h = Math.max(0.06, w.kcal / weekMax);
                const overDay = w.kcal > goals.goal_kcal;
                return (
                  <button
                    key={w.date}
                    type="button"
                    onClick={() => pick(date)}
                    disabled={date > new Date() && w.date !== keyOf(new Date())}
                    aria-label={`${date.toLocaleDateString(undefined, { weekday: "long" })}, ${Math.round(w.kcal)} kcal`}
                    className="flex h-full flex-col items-center justify-end gap-1 disabled:opacity-40"
                  >
                    <span
                      className={`shrink-0 text-[11px] tabular-nums ${on ? "font-semibold" : "text-muted"}`}
                    >
                      {w.kcal > 0 ? (w.kcal / 1000).toFixed(1) : ""}
                    </span>
                    {/* The bar gets the room left after its labels, so heights stay true to scale. */}
                    <span className="flex min-h-0 w-full flex-1 items-end">
                      <span
                        className={`vivid-grow w-full rounded-xl ${on || w.kcal <= 0 ? "" : "vivid-stripe"}`}
                        style={{
                          height: `${h * 100}%`,
                          background: on
                            ? overDay
                              ? "var(--danger)"
                              : "var(--vivid-orange)"
                            : w.kcal <= 0
                              ? "var(--vivid-track)"
                              : undefined,
                        }}
                      />
                    </span>
                    <span className={`shrink-0 text-xs ${on ? "font-semibold" : "text-muted"}`}>
                      {date.toLocaleDateString(undefined, { weekday: "narrow" })}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-muted">Thousand kcal a day. Tap a day to open it.</p>
          </section>

          {/* Meals as cards. */}
          <section aria-label="Your day" className="flex flex-col gap-3">
            <div className="flex items-center gap-2 px-1">
              <h2 className="text-2xl font-semibold tracking-tight">Meals</h2>
              {!loading && dayRating && (
                <span className="text-sm">
                  <span className="sr-only">Day score</span>
                  <RatingChip rating={dayRating} full />
                </span>
              )}
              <span className="flex-1" />
              {!loading && meals.length > 0 && extras && (
                <button
                  type="button"
                  onClick={extras.onShare}
                  disabled={extras.sharing}
                  aria-label="Share day"
                  className="grid size-11 place-items-center rounded-full bg-[var(--surface)] disabled:opacity-50"
                >
                  <Icon name="share" size={19} />
                </button>
              )}
              <button
                type="button"
                onClick={onAddMeal}
                aria-label="Add a meal"
                className="grid size-11 place-items-center rounded-full bg-[var(--surface)]"
              >
                <Icon name="plus" size={20} />
              </button>
            </div>
            {extras && extras.repeatable.length > 0 && (
              <div className="flex flex-wrap gap-2" aria-label="Same as yesterday">
                {extras.repeatable.map(({ type, group, kcal }) => (
                  <button
                    key={type}
                    type="button"
                    disabled={extras.repeating !== null}
                    onClick={() => extras.onRepeat(type, group)}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--surface)] pl-1.5 pr-4 text-sm font-semibold disabled:opacity-50"
                  >
                    <span className="grid size-8 place-items-center rounded-full bg-[var(--vivid-lime)] text-[#151515]">
                      <Icon name="refresh" size={15} />
                    </span>
                    {extras.repeating === type ? "Logging…" : `Same ${type} as yesterday`}
                    <span className="tabular-nums text-muted">{Math.round(kcal)}</span>
                  </button>
                ))}
              </div>
            )}
            {loading ? (
              <div className="flex flex-col gap-3" aria-busy>
                <Skeleton className="h-36 w-full rounded-[28px]" />
                <Skeleton className="h-36 w-full rounded-[28px]" />
              </div>
            ) : events.length === 0 ? (
              <p className="vivid-card px-5 py-6 text-base">
                Nothing logged on this day.
                {isToday && <span className="text-muted"> Snap or type your first meal above.</span>}
              </p>
            ) : (
              <ol className="flex flex-col gap-3">
                {events.map((e, i) => (
                  <li key={e.kind === "meal" ? e.meal.id : e.drink.id} className="flex flex-col gap-3">
                    {i === nowIndex && <NowPill />}
                    {e.kind === "meal" ? (
                      <MealCard
                        meal={e.meal}
                        score={mealScores.get(e.meal)}
                        goalKcal={goals.goal_kcal}
                        onOpen={() => onOpenMeal(e.meal)}
                      />
                    ) : (
                      <DrinkPill drink={e.drink} onOpen={() => setTracker("caffeine")} />
                    )}
                  </li>
                ))}
                {isToday && nowIndex === -1 && (
                  <li>
                    <NowPill />
                  </li>
                )}
              </ol>
            )}
          </section>

          {/* Trackers: rounded tiles, a few filled in colour. */}
          <section aria-label="Trackers">
            <h2 className="mb-3 px-1 text-2xl font-semibold tracking-tight">Trackers</h2>
            <div className="grid grid-cols-2 gap-3">
              <Tile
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
                  isToday
                    ? { label: "Add a 250 ml glass of water", onClick: () => void quickWater() }
                    : undefined
                }
              />
              <Tile
                label="Caffeine"
                icon="flash"
                tone={caffeineMg > CAFFEINE_LIMIT_MG ? "danger" : "lime"}
                value={`${caffeineMg} mg`}
                detail={caffeineMg > CAFFEINE_LIMIT_MG ? "Over the limit" : `of ${CAFFEINE_LIMIT_MG} mg`}
                pct={caffeineMg / CAFFEINE_LIMIT_MG}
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
              <Tile
                label="Activity"
                icon="flame"
                tone="green"
                value={burnedKcal > 0 ? `${Math.round(burnedKcal)}` : "–"}
                detail={activityDetail(burnedKcal, extras?.sleepMin ?? null)}
                onOpen={() => setTracker("activity")}
              />
              {isToday && fasting?.fasting_enabled ? (
                <FastingTile settings={fasting} onOpen={() => setTracker("fasting")} />
              ) : (
                <Tile
                  label="Vitamins"
                  icon="shield"
                  value={micro ? `${micro.pct}%` : "–"}
                  detail={micro ? `${micro.label}, lowest so far` : "Iron, calcium and more"}
                  onOpen={() => setTracker("micros")}
                />
              )}
              {isToday && fasting?.fasting_enabled && (
                <Tile
                  label="Vitamins"
                  icon="shield"
                  value={micro ? `${micro.pct}%` : "–"}
                  detail={micro ? `${micro.label}, lowest so far` : "Iron, calcium and more"}
                  onOpen={() => setTracker("micros")}
                />
              )}
              <Tile
                label="Insights"
                icon="sparkle"
                tone="orange"
                wide={!(isToday && fasting?.fasting_enabled)}
                value={
                  weekStats.trend === null
                    ? "–"
                    : `${weekStats.trend > 0 ? "+" : weekStats.trend < 0 ? "−" : ""}${Math.abs(weekStats.trend)}%`
                }
                detail={weekStats.trend === null ? "After 2 logged days" : "kcal vs last week"}
                onOpen={() => setTracker("insights")}
              />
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

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onAskCoach}
              className="flex h-14 items-center justify-between gap-2 rounded-full bg-[var(--foreground)] pl-5 pr-1.5 font-semibold text-[var(--background)]"
            >
              Ask coach
              <span className="grid size-11 place-items-center rounded-full bg-[var(--vivid-lime)] text-[#151515]">
                <Icon name="sparkle" size={20} />
              </span>
            </button>
            <button
              type="button"
              onClick={onPlanMeals}
              className="inline-flex h-14 items-center justify-center gap-2 rounded-full bg-[var(--surface)] font-semibold"
            >
              <Icon name="calendar" size={20} />
              Plan meals
            </button>
          </div>
        </div>
      )}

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

// What's left as a thick ring on deep green: lime for eaten, the number in the middle.
function LeftRing({
  left,
  goal,
  burned,
  eaten,
  loading,
}: {
  left: number;
  goal: number;
  burned: number;
  eaten: number;
  loading: boolean;
}) {
  // The ring fills as the number counts, from empty on first show.
  const shownEaten = useCountUp(loading ? 0 : goal - left, 700, 160);
  const pct = Math.min(1, Math.max(0, shownEaten / Math.max(1, goal)));
  const r = 42;
  const len = 2 * Math.PI * r;
  return (
    <section className="vivid-green flex flex-col rounded-[28px] p-4" aria-label="Calories left">
      <h2 className="text-base font-semibold">{left < 0 ? "Over" : "Left"}</h2>
      <div className="relative mx-auto my-2 aspect-square w-full max-w-[9rem]">
        <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
          <circle cx="50" cy="50" r={r} fill="none" stroke="rgb(255 255 255 / 0.18)" strokeWidth="9" />
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={left < 0 ? "#ff8a6b" : "var(--vivid-lime)"}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={`${pct * len} ${len}`}
          />
        </svg>
        <span className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="vivid-num text-3xl leading-none">
            {loading ? "…" : <CountUp value={Math.round(Math.abs(left))} delay={160} />}
          </span>
          <span className="text-xs">kcal</span>
        </span>
      </div>
      <p className="text-sm">
        {burned > 0
          ? `Burned ${Math.round(burned).toLocaleString()} · Net ${Math.round(eaten - burned).toLocaleString()}`
          : "Burned –"}
      </p>
    </section>
  );
}

function NowPill() {
  return (
    <p className="mx-auto inline-flex items-center gap-2 rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold">
      <span aria-hidden className="size-2 rounded-full bg-[var(--vivid-orange)]" />
      Now, {clock(new Date())}
    </p>
  );
}

function MealCard({
  meal,
  score,
  goalKcal,
  onOpen,
}: {
  meal: Meal;
  score?: MealScore | null;
  goalKcal: number;
  onOpen: () => void;
}) {
  const t = totals(meal.meal_items);
  const name = meal.title || meal.meal_items.map((i) => i.name).join(", ") || "Meal";
  // Macro share by calories: 4 kcal a gram for protein and carbs, 9 for fat.
  const p = t.protein_g * 4;
  const c = t.carbs_g * 4;
  const f = t.fat_g * 9;
  const sum = Math.max(1, p + c + f);
  return (
    <button type="button" onClick={onOpen} className="vivid-card flex w-full flex-col gap-3 p-4 text-left">
      <span className="flex items-start gap-3">
        {meal.photo_url ? (
          <span className="relative size-14 shrink-0 overflow-hidden rounded-2xl bg-[var(--surface-2)]">
            <MealPhoto url={meal.photo_url} />
          </span>
        ) : (
          <span
            aria-hidden
            className="grid size-14 shrink-0 place-items-center rounded-2xl"
            style={{ background: `color-mix(in oklab, var(--meal-${meal.meal_type}) 18%, var(--surface))` }}
          >
            <Icon name="meal" size={22} />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-lg font-semibold leading-snug">{name}</span>
          <span className="text-sm text-muted">
            {titleCase(meal.meal_type)} · {clock(new Date(meal.eaten_at))}
          </span>
        </span>
        {score && <RatingChip rating={score} />}
      </span>
      <span className="flex items-baseline justify-between">
        <span className="text-xl font-semibold tabular-nums">{Math.round(t.kcal)} kcal</span>
        <span className="text-sm text-muted tabular-nums">
          {Math.round((t.kcal / Math.max(1, goalKcal)) * 100)}% of goal
        </span>
      </span>
      <span className="flex h-2 gap-1" aria-hidden>
        <span className="rounded-full bg-[var(--vivid-orange)]" style={{ width: `${(p / sum) * 100}%` }} />
        <span className="rounded-full bg-[var(--carbs)]" style={{ width: `${(c / sum) * 100}%` }} />
        <span className="rounded-full bg-[var(--fat)]" style={{ width: `${(f / sum) * 100}%` }} />
      </span>
      <span className="flex gap-4 text-sm tabular-nums">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-full bg-[var(--vivid-orange)]" />
          Protein {Math.round(t.protein_g)} g
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-full bg-[var(--carbs)]" />
          Carbs {Math.round(t.carbs_g)} g
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-full bg-[var(--fat)]" />
          Fat {Math.round(t.fat_g)} g
        </span>
      </span>
    </button>
  );
}

function DrinkPill({ drink, onOpen }: { drink: CaffeineEntry; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${drink.drink}, ${drink.mg} mg caffeine at ${clock(new Date(drink.taken_at))}`}
      className="flex min-h-12 w-full items-center gap-3 rounded-full bg-[var(--surface)] px-4 text-left text-sm"
    >
      <span className="grid size-7 place-items-center rounded-full bg-[var(--vivid-lime)] text-[#151515]">
        <Icon name="flash" size={14} />
      </span>
      <span className="min-w-0 flex-1 truncate font-semibold">{drink.drink}</span>
      <span className="tabular-nums text-muted">{clock(new Date(drink.taken_at))}</span>
      <span className="font-semibold tabular-nums">{drink.mg} mg</span>
    </button>
  );
}

function Tile({
  label,
  icon,
  value,
  detail,
  pct,
  tone,
  wide,
  onOpen,
  quick,
}: {
  label: string;
  icon: string;
  value: string;
  detail: string;
  pct?: number;
  tone?: "lime" | "green" | "orange" | "danger";
  // Spans both columns, so an odd tile doesn't sit alone.
  wide?: boolean;
  onOpen: () => void;
  // A one-tap action on the tile itself, like adding a glass of water.
  quick?: { label: string; onClick: () => void };
}) {
  const fill =
    tone === "lime"
      ? "vivid-lime"
      : tone === "green"
        ? "vivid-green"
        : tone === "orange"
          ? "vivid-orange"
          : tone === "danger"
            ? "bg-[var(--danger)] text-white"
            : "bg-[var(--surface)]";
  const onColour = tone !== undefined;
  return (
    <div className={`relative rounded-[28px] ${fill} ${wide ? "col-span-2" : ""}`}>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-32 w-full flex-col gap-1 p-4 text-left"
        aria-label={`${label}: ${value}, ${detail}. Open`}
      >
        <span className={`flex items-center gap-1.5 text-sm font-semibold ${onColour ? "" : "text-muted"}`}>
          <Icon name={(tone === "danger" ? "warning" : icon) as never} size={16} />
          {label}
        </span>
        <span className="vivid-num mt-auto text-[32px] leading-tight">{value}</span>
        <span className={`text-sm ${onColour ? "" : "text-muted"}`}>{detail}</span>
        {pct !== undefined && (
          <span
            className={`mt-1 h-1.5 w-full overflow-hidden rounded-full ${onColour ? "bg-black/15" : "bg-[var(--vivid-track)]"}`}
            aria-hidden
          >
            <span
              className="block h-full rounded-full"
              style={{
                width: `${Math.min(1, pct) * 100}%`,
                background: onColour ? "currentColor" : "var(--foreground)",
              }}
            />
          </span>
        )}
      </button>
      {quick && (
        <button
          type="button"
          onClick={quick.onClick}
          aria-label={quick.label}
          className={`absolute right-2 top-2 grid size-10 place-items-center rounded-full ${
            onColour ? "bg-black/10" : "bg-[var(--surface-2)]"
          }`}
        >
          <Icon name="plus" size={18} />
        </button>
      )}
    </div>
  );
}

// Where the fasting window stands right now: time left to fast, or until eating ends.
function FastingTile({ settings, onOpen }: { settings: FastingSettings; onOpen: () => void }) {
  const now = new Date();
  const state = fastingState(now, settings.eating_start, settings.eating_end);
  const minutes = Math.max(0, Math.ceil((state.endsAt.getTime() - now.getTime()) / 60_000));
  return (
    <Tile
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
