"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import type { DayTotals, Goals, Meal } from "@/lib/data";
import { addWater, getWater } from "@/lib/data";
import {
  CAFFEINE_LIMIT_MG,
  addCaffeine,
  getCaffeine,
  lastCaffeine,
  type CaffeineEntry,
} from "@/lib/caffeine";
import { feedback } from "@/lib/feedback";
import { snack } from "@/lib/snackbar";
import { fastingState, getFastingSettings, type FastingSettings } from "@/lib/fasting";
import { totals } from "@/lib/nutrition";
import type { MealScore } from "@/lib/score";
import type { MealType } from "@/components/ui/types";
import Icon from "@/components/ui/Icon";
import Sheet from "@/components/ui/Sheet";
import Avatar from "@/components/ui/Avatar";
import MealPhoto from "@/components/ui/MealPhoto";
import { haptic } from "@/lib/feedback";
import type { DayExtras } from "@/components/dayExtras";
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

// The Glow layout: the day as one story, read from top to bottom.
//   1. A week rail to move between days.
//   2. The fuel line: calories left, and one bar split by meal, so you see where the
//      day's calories went at a glance.
//   3. Three upright macro meters side by side.
//   4. The timeline: meals and caffeine at the time you had them, with "now" and the
//      next meal waiting on it.
//   5. Trackers as a row of small tiles; each opens its full card.

const TYPES: MealType[] = ["breakfast", "lunch", "dinner", "snack"];
const titleCase = (value: string) => value[0].toUpperCase() + value.slice(1);
const clock = (date: Date) => date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const keyOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

type Tracker = "water" | "caffeine" | "activity" | "fasting" | "micros" | "week" | "insights";

export default function GlowDay({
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

  // Each meal type's share of the goal, for the fuel line.
  const byType = TYPES.map((type) => ({
    type,
    kcal: totals(meals.filter((m) => m.meal_type === type).flatMap((m) => m.meal_items)).kcal,
  })).filter((t) => t.kcal > 0);
  const scale = Math.max(goals.goal_kcal, day.kcal, 1);

  const closeTracker = () => {
    setTracker(null);
    setReloadTiles((n) => n + 1);
  };

  return (
    <div className="flex flex-col gap-5 md:col-span-2">
      {/* Top bar: the day's name, coach and calendar within reach of a thumb. */}
      <header className="flex items-center gap-3">
        <button
          aria-label="Open profile"
          onClick={onOpenMe}
          className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-surface-2 text-base font-bold text-brand"
        >
          <Avatar url={avatar} initial={email.slice(0, 1).toUpperCase() || "•"} />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-black leading-tight tracking-tight">
            {isToday ? "Today" : selected.toLocaleDateString(undefined, { weekday: "long" })}
          </h1>
          <p className="flex items-center gap-1 text-sm text-muted">
            {selected.toLocaleDateString(undefined, { day: "numeric", month: "long" })}
            {streak > 0 && (
              // Compact so the header fits beside its buttons; tap for the full streak.
              <button
                type="button"
                onClick={extras?.onStreak}
                aria-label={extras?.streakText ?? `${streak} day streak`}
                className="inline-flex shrink-0 items-center gap-0.5 tabular-nums"
              >
                <span aria-hidden>·</span>
                <Icon name="flame" size={14} filled className="ml-0.5" />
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
            className="icon-btn"
            onClick={() => haptic()}
          >
            <Icon name="refresh" />
          </a>
        )}
        <button aria-label="Ask coach" onClick={onAskCoach} className="glow-orb-btn" type="button">
          <span aria-hidden className="coach-orb !h-6 !w-6" />
        </button>
        <button aria-label="Browse history" className="icon-btn" onClick={onOpenHistory} type="button">
          <Icon name="calendar" />
        </button>
      </header>

      {/* Week rail. */}
      <nav aria-label="Choose a day" className="flex items-center gap-1">
        <button
          type="button"
          className="icon-btn shrink-0"
          aria-label="Previous week"
          onClick={() => {
            const d = new Date(selected);
            d.setDate(d.getDate() - 7);
            onSelect(d);
          }}
        >
          <Icon name="chevron" className="rotate-180" />
        </button>
        <div className="grid flex-1 grid-cols-7 gap-1">
          {week.map((w) => {
            const date = new Date(`${w.date}T12:00`);
            const future = date > new Date() && w.date !== keyOf(new Date());
            const on = w.date === dayKey;
            const pct = Math.min(1, w.kcal / Math.max(1, goals.goal_kcal));
            return (
              <button
                key={w.date}
                type="button"
                disabled={future}
                aria-pressed={on}
                aria-label={`${date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}, ${Math.round(w.kcal)} kcal`}
                onClick={() => onSelect(date)}
                className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl text-sm disabled:opacity-30 ${
                  on
                    ? "bg-[var(--accent,var(--brand))] text-[var(--accent-fg,var(--brand-ink))]"
                    : "bg-surface"
                }`}
              >
                <span className="text-xs font-semibold opacity-80">
                  {date.toLocaleDateString(undefined, { weekday: "narrow" })}
                </span>
                <span className="font-bold tabular-nums">{date.getDate()}</span>
                <span className="h-1 w-6 overflow-hidden rounded-full bg-current/20" aria-hidden>
                  <span className="block h-full rounded-full bg-current" style={{ width: `${pct * 100}%` }} />
                </span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="icon-btn shrink-0"
          aria-label="Next week"
          disabled={isToday || week.some((w) => w.date === keyOf(new Date()))}
          onClick={() => {
            const d = new Date(selected);
            d.setDate(d.getDate() + 7);
            const today = new Date();
            onSelect(d > today ? today : d);
          }}
        >
          <Icon name="chevron-right" />
        </button>
      </nav>

      {error && <p className="rounded-2xl bg-surface p-4 text-sm text-danger">{error}</p>}

      {/* Fuel line. */}
      <section className="glow-panel p-5" aria-label="Calories">
        <p className="flex justify-between gap-3 text-sm text-muted tabular-nums">
          <span>
            {goalLabel} {goals.goal_kcal.toLocaleString()} kcal
          </span>
          <span>{Math.round(day.kcal).toLocaleString()} eaten</span>
        </p>
        <p className={`mt-1 flex items-baseline gap-2 ${over && overIsBad ? "text-danger" : ""}`}>
          <span className="glow-number text-6xl font-black tracking-tight tabular-nums">
            {loading ? "…" : <CountUp value={Math.abs(left)} />}
          </span>
          <span className="text-base font-semibold">{over ? "kcal over" : "kcal left"}</span>
        </p>
        <div
          className="mt-4 flex h-4 w-full overflow-hidden rounded-full bg-surface-2"
          role="img"
          aria-label={`${Math.round(day.kcal)} of ${goals.goal_kcal} kcal eaten. ${byType
            .map((t) => `${titleCase(t.type)} ${Math.round(t.kcal)}`)
            .join(", ")}`}
        >
          {byType.map((t) => (
            <span
              key={t.type}
              className="h-full border-r-2 border-[var(--surface)] last:border-r-0"
              style={{ width: `${(t.kcal / scale) * 100}%`, background: `var(--meal-${t.type})` }}
            />
          ))}
        </div>
        {over && (
          <div className="relative mt-1 h-0">
            <span
              className="absolute -top-6 h-6 w-0.5 bg-foreground/70"
              style={{ left: `${(goals.goal_kcal / scale) * 100}%` }}
              aria-hidden
            />
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {byType.length === 0 ? (
            <span className="text-muted">Nothing logged yet.</span>
          ) : (
            byType.map((t) => (
              <span key={t.type} className="inline-flex items-center gap-1.5">
                <span
                  className="size-2.5 rounded-full"
                  style={{ background: `var(--meal-${t.type})` }}
                  aria-hidden
                />
                {titleCase(t.type)}
                <b className="font-semibold tabular-nums">{Math.round(t.kcal)}</b>
              </span>
            ))
          )}
          {burnedKcal > 0 && (
            <span className="inline-flex items-center gap-1.5 text-muted">
              <Icon name="flame" size={14} filled className="text-brand" />
              Burned {Math.round(burnedKcal)}
            </span>
          )}
        </div>
      </section>

      {/* Macro meters. */}
      <section className="glow-panel grid grid-cols-3 gap-3 p-4" aria-label="Macros">
        {[
          { label: "Protein", value: day.protein_g, goal: goals.goal_protein_g, color: "var(--protein)" },
          { label: "Carbs", value: day.carbs_g, goal: goals.goal_carbs_g, color: "var(--carbs)" },
          { label: "Fat", value: day.fat_g, goal: goals.goal_fat_g, color: "var(--fat)" },
        ].map((m) => {
          const pct = Math.min(1, m.value / Math.max(1, m.goal));
          return (
            <div key={m.label} className="flex items-end gap-3">
              <div
                className="relative h-24 w-3 shrink-0 overflow-hidden rounded-full bg-surface-2"
                role="progressbar"
                aria-label={m.label}
                aria-valuemin={0}
                aria-valuemax={m.goal}
                aria-valuenow={Math.round(m.value)}
              >
                <span
                  className="absolute inset-x-0 bottom-0 rounded-full transition-[height] duration-700 motion-reduce:transition-none"
                  style={{ height: `${pct * 100}%`, background: m.color }}
                />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-muted">{m.label}</p>
                <p className="text-2xl font-black tabular-nums leading-tight">{Math.round(m.value)}</p>
                <p className="text-xs text-muted tabular-nums">of {m.goal} g</p>
              </div>
            </div>
          );
        })}
      </section>
      {isToday && <ProteinPace eaten={day.protein_g} goal={goals.goal_protein_g} />}

      {/* Timeline. */}
      <section aria-label="Your day">
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-lg font-bold">Your day</h2>
          <button
            type="button"
            onClick={onAddMeal}
            className="btn-secondary inline-flex min-h-10 items-center gap-1.5 px-3 text-sm"
          >
            <Icon name="plus" size={16} />
            Add
          </button>
        </div>
        {extras && extras.repeatable.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2" aria-label="Same as yesterday">
            {extras.repeatable.map(({ type, group, kcal }) => (
              <button
                key={type}
                type="button"
                disabled={extras.repeating !== null}
                onClick={() => extras.onRepeat(type, group)}
                className="chip inline-flex items-center gap-1.5 normal-case"
              >
                <Icon name="refresh" size={16} style={{ color: `var(--meal-${type})` }} />
                {extras.repeating === type ? "Logging…" : `Same ${type} as yesterday`}
                <span className="tabular-nums text-muted">{Math.round(kcal)}</span>
              </button>
            ))}
          </div>
        )}
        {loading ? (
          <div className="glow-panel h-40 animate-pulse" aria-busy />
        ) : (
          <ol className="relative ml-4 border-l-2 border-[var(--edge,var(--surface-2))] pl-5">
            {events.length === 0 && !suggestedType && (
              <li className="py-3 text-sm text-muted">Nothing logged on this day.</li>
            )}
            {events.map((e, i) => (
              <Fragment key={e.kind === "meal" ? e.meal.id : e.drink.id}>
                {i === nowIndex && (
                  <TimelineRow>
                    <NowMarker suggestedType={suggestedType} onSnap={onSnap} onType={onType} />
                  </TimelineRow>
                )}
                <TimelineRow>
                  {e.kind === "meal" ? (
                    <MealNode
                      meal={e.meal}
                      score={mealScores.get(e.meal)}
                      onOpen={() => onOpenMeal(e.meal)}
                    />
                  ) : (
                    <DrinkNode drink={e.drink} onOpen={() => setTracker("caffeine")} />
                  )}
                </TimelineRow>
              </Fragment>
            ))}
            {isToday && nowIndex === -1 && (
              <TimelineRow>
                <NowMarker suggestedType={suggestedType} onSnap={onSnap} onType={onType} />
              </TimelineRow>
            )}
          </ol>
        )}
      </section>

      {/* Trackers. */}
      <section aria-label="Trackers">
        <h2 className="mb-2 px-1 text-lg font-bold">Trackers</h2>
        <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
              isToday ? { label: "Add a 250 ml glass of water", onClick: () => void quickWater() } : undefined
            }
          />
          <Tile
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
          <Tile
            label="Activity"
            icon="flame"
            value={burnedKcal > 0 ? `${Math.round(burnedKcal)}` : "–"}
            detail={burnedKcal > 0 ? "kcal burned" : "Apple Health"}
            onOpen={() => setTracker("activity")}
          />
          {isToday && fasting?.fasting_enabled && (
            <FastingTile settings={fasting} onOpen={() => setTracker("fasting")} />
          )}
          <Tile
            label="Vitamins"
            icon="shield"
            value={micro ? `${micro.pct}%` : "–"}
            detail={micro ? `${micro.label}, lowest so far` : "Iron, calcium and more"}
            onOpen={() => setTracker("micros")}
          />
          {isToday && (
            <Tile
              label="This week"
              icon="bars"
              value={weekAvg !== null ? weekAvg.toLocaleString() : "–"}
              detail={weekAvg !== null ? "avg kcal a day" : "No days logged yet"}
              onOpen={() => setTracker("week")}
            />
          )}
          <Tile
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
          className="btn-secondary inline-flex min-h-12 items-center justify-center gap-2 text-sm"
        >
          <Icon name="sparkle" size={18} />
          Ask coach
        </button>
        <button
          type="button"
          onClick={onPlanMeals}
          className="btn-secondary inline-flex min-h-12 items-center justify-center gap-2 text-sm"
        >
          <Icon name="calendar" size={18} />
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

function TimelineRow({ children }: { children: React.ReactNode }) {
  return (
    <li className="pb-4 last:pb-0">
      <div className="relative">{children}</div>
    </li>
  );
}

function Dot({ color }: { color: string }) {
  return (
    <span
      aria-hidden
      className="absolute -left-[1.78rem] top-1/2 size-3.5 -translate-y-1/2 rounded-full border-2 border-[var(--background)]"
      style={{ background: color }}
    />
  );
}

function MealNode({ meal, score, onOpen }: { meal: Meal; score?: MealScore | null; onOpen: () => void }) {
  const t = totals(meal.meal_items);
  const name = meal.title || meal.meal_items.map((i) => i.name).join(", ") || "Meal";
  return (
    <>
      <Dot color={`var(--meal-${meal.meal_type})`} />
      <button
        type="button"
        onClick={onOpen}
        className="glow-panel flex w-full items-center gap-3 p-3 text-left"
      >
        <span
          className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl"
          style={{ background: `color-mix(in srgb, var(--meal-${meal.meal_type}) 18%, var(--surface-2))` }}
        >
          {meal.photo_url ? (
            <MealPhoto url={meal.photo_url} />
          ) : (
            <Icon name="meal" size={24} style={{ color: `var(--meal-${meal.meal_type})` }} />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-xs text-muted">
            <span className="font-semibold" style={{ color: `var(--meal-${meal.meal_type})` }}>
              {titleCase(meal.meal_type)}
            </span>
            {clock(new Date(meal.eaten_at))}
          </span>
          <span className="line-clamp-2 font-bold leading-snug">{name}</span>
          <span className="text-xs text-muted tabular-nums">
            P {Math.round(t.protein_g)} · C {Math.round(t.carbs_g)} · F {Math.round(t.fat_g)} g
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="text-lg font-black tabular-nums">{Math.round(t.kcal)}</span>
          {score && <RatingChip rating={score} />}
        </span>
      </button>
    </>
  );
}

function DrinkNode({ drink, onOpen }: { drink: CaffeineEntry; onOpen: () => void }) {
  return (
    <>
      <Dot color="var(--carbs)" />
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-11 w-full items-center gap-2 rounded-2xl px-3 text-left text-sm"
        aria-label={`${drink.drink}, ${drink.mg} mg caffeine at ${clock(new Date(drink.taken_at))}`}
      >
        <span className="text-muted tabular-nums">{clock(new Date(drink.taken_at))}</span>
        <span className="min-w-0 flex-1 truncate">{drink.drink}</span>
        <span className="font-semibold tabular-nums">{drink.mg} mg</span>
      </button>
    </>
  );
}

function NowMarker({
  suggestedType,
  onSnap,
  onType,
}: {
  suggestedType?: MealType;
  onSnap: (mealType?: MealType) => void;
  onType: (mealType?: MealType) => void;
}) {
  return (
    <div className="relative">
      <span
        aria-hidden
        className="absolute -left-[1.82rem] top-1 size-4 rounded-full border-4 border-[var(--background)] bg-[var(--accent,var(--brand))]"
      />
      <p className="text-sm font-semibold text-[var(--accent,var(--brand))]">Now, {clock(new Date())}</p>
      {suggestedType && (
        <div className="mt-2 flex items-center gap-2 rounded-2xl border border-dashed border-[var(--edge,var(--surface-2))] p-3">
          <p className="min-w-0 flex-1 text-sm font-semibold">{titleCase(suggestedType)} next?</p>
          <button
            type="button"
            onClick={() => onSnap(suggestedType)}
            className="btn-primary inline-flex min-h-10 items-center gap-1.5 px-3 text-sm"
          >
            <Icon name="camera" size={16} />
            Snap
          </button>
          <button
            type="button"
            onClick={() => onType(suggestedType)}
            className="btn-secondary inline-flex min-h-10 items-center gap-1.5 px-3 text-sm"
          >
            <Icon name="pencil" size={16} />
            Type
          </button>
        </div>
      )}
    </div>
  );
}

function Tile({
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
  // A one-tap action on the tile itself, like adding a glass of water.
  quick?: { label: string; onClick: () => void };
}) {
  return (
    <div className="glow-panel relative flex w-32 shrink-0 snap-start">
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full flex-col gap-2 rounded-[inherit] p-3 text-left"
        aria-label={`${label}: ${value}, ${detail}. Open`}
      >
        <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
          <Icon name={icon as never} size={14} />
          {label}
        </span>
        <span className={`text-xl font-black tabular-nums leading-tight ${warn ? "text-danger" : ""}`}>
          {value}
        </span>
        <span className="text-xs text-muted">{detail}</span>
        {pct !== undefined && (
          <span className="h-1 w-full overflow-hidden rounded-full bg-surface-2" aria-hidden>
            <span
              className="block h-full rounded-full"
              style={{
                width: `${Math.min(1, pct) * 100}%`,
                background: warn ? "var(--danger)" : "var(--accent, var(--brand))",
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
          className="absolute right-1.5 top-1.5 grid size-9 place-items-center rounded-full bg-surface-2 text-foreground"
        >
          <Icon name="plus" size={16} />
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
  const left = `${Math.floor(minutes / 60)} h ${minutes % 60} m`;
  return (
    <Tile
      label="Fasting"
      icon="timer"
      value={left}
      detail={state.phase === "eating" ? "left to eat" : "left to fast"}
      pct={state.progress}
      onOpen={onOpen}
    />
  );
}
