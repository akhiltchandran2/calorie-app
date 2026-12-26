"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { totals } from "@/lib/nutrition";
import {
  DEFAULT_GOALS,
  deleteMeal,
  getGoals,
  getMeals,
  getWeekKcal,
  logAgain,
  getDayTotals,
  getAvatarUrl,
  getActivity,
  hasHealthKey,
  saveFavorite,
  type DayTotals,
  type Goals,
  type Meal,
  refreshWidget,
} from "@/lib/data";
import Gauge from "@/components/ui/Gauge";
import MacroRing from "@/components/ui/MacroRing";
import Sheet from "@/components/ui/Sheet";
import Skeleton from "@/components/ui/Skeleton";
import type { MealType } from "@/components/ui/types";
import { supabase } from "@/lib/supabase";
import Icon from "@/components/ui/Icon";
import History from "@/components/History";
import Insights from "@/components/Insights";
import WaterCard from "@/components/WaterCard";
import CaffeineCard from "@/components/CaffeineCard";
import FastingCard from "@/components/FastingCard";
import MicrosCard from "@/components/MicrosCard";
import PlannedMeals from "@/components/PlannedMeals";
import WeeklySummary from "@/components/WeeklySummary";
import FitsToday from "@/components/FitsToday";
import MealAdjust from "@/components/MealAdjust";
import DayRing from "@/components/ui/DayRing";
import Coach, { type CoachFood } from "@/components/Coach";
import RatingChip from "@/components/ui/RatingChip";
import { PLAN_FOR, rateFood, rateMeal, scoreDayMeals } from "@/lib/rating";
import { usePlan } from "@/lib/goalPlan";
import Planner from "@/components/Planner";
import { FREEZES_PER_MONTH, getStreakWithFreeze } from "@/lib/insights";
import ActivityCard, { SYNC_SHORTCUT } from "@/components/ActivityCard";
import { motionEnabled } from "@/lib/prefs";
import { feedback, haptic, play } from "@/lib/feedback";
import { snack, useSnackError } from "@/lib/snackbar";
import { deleteWithUndo } from "@/lib/undo";
import CountUp from "@/components/ui/CountUp";
import Avatar from "@/components/ui/Avatar";
import MealPhoto from "@/components/ui/MealPhoto";
import { useStickyColumn } from "@/lib/useStickyColumn";
import WeekChart from "@/components/WeekChart";
import ProteinPace from "@/components/ProteinPace";
import GlowDay from "@/components/GlowDay";
import RawDay from "@/components/RawDay";
import VividDay from "@/components/VividDay";
import type { DayExtras } from "@/components/dayExtras";
import { useStyle } from "@/lib/theme";
import { shareDayCard } from "@/lib/shareCard";

const TYPES: MealType[] = ["breakfast", "lunch", "dinner", "snack"];
const titleCase = (value: string) => value[0].toUpperCase() + value.slice(1);
const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const startOfDay = (date: Date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
};
const prettyDate = (date: Date) =>
  date.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

// Dark text on a light tint of the macro color keeps 4.5:1 contrast in both themes.

// "12 day streak. 1 freeze used, 2 left this month." Freezes cover missed days.
function streakText({
  days,
  freezesUsed,
  freezesLeft,
}: {
  days: number;
  freezesUsed: number;
  freezesLeft: number;
}) {
  const used = freezesUsed
    ? ` ${freezesUsed} missed ${freezesUsed === 1 ? "day was" : "days were"} frozen.`
    : "";
  return `${days} day streak.${used} ${freezesLeft} of ${FREEZES_PER_MONTH} freezes left this month.`;
}

function MacroPill({ label, grams, color }: { label: string; grams: number; color: string }) {
  return (
    <span
      className="rounded-full px-2 py-0.5 text-foreground"
      style={{ background: `color-mix(in srgb, ${color} 22%, transparent)` }}
    >
      {label} {Math.round(grams)}g
    </span>
  );
}

// Word status for a value against its goal, shown as a pill on Minimal tiles.
function status(value: number, goal: number) {
  const pct = value / Math.max(1, goal);
  return pct > 1.05 ? "OVER" : pct >= 0.5 ? "ON TRACK" : "LOW";
}

// Minimal style hero (hidden in Classic): big light-weight number and a bento
// grid of flat green tiles, after the reference in the Minimal theme request.
function MinimalHero({
  kcal,
  left,
  goals,
  protein,
  carbs,
  fat,
  showEaten,
  onFlip,
  animatedKcal,
  overIsBad = true,
  goalLabel = "Budget",
}: {
  kcal: number;
  left: number;
  goals: Goals;
  protein: number;
  carbs: number;
  fat: number;
  showEaten: boolean;
  onFlip: () => void;
  animatedKcal: number;
  // False on a bulk while only a little over: going over is the point then.
  overIsBad?: boolean;
  // "Target" on a bulk, where the goal is a number to reach.
  goalLabel?: string;
}) {
  const pill = "rounded-full bg-black/10 px-2.5 py-0.5 text-xs font-semibold tracking-wide dark:bg-white/15";
  return (
    <div className="only-minimal w-full">
      <p className="text-sm leading-tight">
        {goalLabel}
        <br />
        <span className="text-muted">{goals.goal_kcal.toLocaleString()} kcal a day</span>
      </p>
      <button
        onClick={onFlip}
        aria-pressed={showEaten}
        aria-label={`Show ${showEaten ? "calories left" : "calories eaten"}`}
        className="mt-4 block text-left"
      >
        <span
          className={`block text-[88px] font-light leading-[0.9] tracking-[-0.06em] ${left < 0 && overIsBad ? "text-danger" : "text-brand"}`}
        >
          {Math.round(showEaten ? animatedKcal : Math.abs(goals.goal_kcal - animatedKcal)).toLocaleString()}
        </span>
        <span
          className={`mt-2 flex items-center gap-1 text-sm ${left < 0 && overIsBad ? "font-semibold text-danger" : "text-muted"}`}
        >
          {showEaten ? "kcal eaten" : left >= 0 ? "kcal left" : "kcal over"}
        </span>
      </button>
      <div className="mt-3">
        <div
          className="h-1.5 overflow-hidden rounded-full bg-surface-2"
          role="progressbar"
          aria-label="Calories eaten"
          aria-valuemin={0}
          aria-valuemax={goals.goal_kcal}
          aria-valuenow={Math.round(kcal)}
        >
          <div
            className="h-full rounded-full transition-[width] duration-700 motion-reduce:transition-none"
            style={{
              width: `${Math.min(100, (animatedKcal / Math.max(1, goals.goal_kcal)) * 100)}%`,
              background: left < 0 ? "var(--danger)" : "var(--brand)",
            }}
          />
        </div>
        {left < 0 ? (
          // Over: the big number already says how much; one plain line for the rest.
          <p className="mt-1.5 text-xs text-muted tabular-nums">
            {Math.round(animatedKcal).toLocaleString()} of {goals.goal_kcal.toLocaleString()} kcal eaten
          </p>
        ) : (
          <div className="mt-1.5 flex justify-between text-xs text-muted tabular-nums">
            <span>{Math.round(animatedKcal).toLocaleString()} eaten</span>
            <span>{Math.round((animatedKcal / Math.max(1, goals.goal_kcal)) * 100)}% of budget</span>
          </div>
        )}
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2.5">
        <div className="col-span-2 flex items-start justify-between rounded-3xl bg-tile-1 p-4 text-tile-1-fg">
          <div>
            <p className="text-sm">Protein</p>
            <p className="mt-3 text-4xl font-light tracking-[-0.04em]">
              <CountUp value={protein} delay={90} />
              <span className="text-base tracking-normal"> / {goals.goal_protein_g} g</span>
            </p>
          </div>
          <span className={pill}>{status(protein, goals.goal_protein_g)}</span>
        </div>
        <div className="row-span-2 flex min-h-48 flex-col justify-between rounded-3xl bg-tile-3 p-4 text-tile-3-fg">
          <p className="text-sm">Carbs</p>
          <p className="text-4xl font-light tracking-[-0.04em]">
            <CountUp value={carbs} delay={160} />
            <span className="block text-sm tracking-normal opacity-80">of {goals.goal_carbs_g} g</span>
          </p>
        </div>
        <div className="rounded-3xl bg-tile-2 p-4 text-tile-2-fg">
          <p className="text-sm">Fat</p>
          <p className="mt-2 text-3xl font-light tracking-[-0.04em]">
            <CountUp value={fat} delay={230} />
            <span className="text-sm tracking-normal"> / {goals.goal_fat_g} g</span>
          </p>
        </div>
        <div className="rounded-3xl bg-tile-2 p-4 text-tile-2-fg">
          <p className="text-sm">Eaten</p>
          <p className="mt-2 text-3xl font-light tracking-[-0.04em]">
            <CountUp value={kcal} delay={300} />
          </p>
          <span className={pill}>{status(kcal, goals.goal_kcal)}</span>
        </div>
      </div>
    </div>
  );
}

export default function Today({
  onSnap,
  onType,
  onAddMeal,
  onDayChange,
  onEditMeal,
  onOpenMe,
  celebrate,
  reloadToken = 0,
  initialDay,
  onLoaded,
  onLogFood,
  active,
}: {
  onSnap: (mealType?: MealType) => void;
  onType: (mealType?: MealType) => void;
  onAddMeal: () => void;
  // The selected day (YYYY-MM-DD), or undefined when it's today.
  onDayChange?: (day: string | undefined) => void;
  onEditMeal?: (meal: Meal) => void;
  onOpenMe: () => void;
  // Goes up after each meal is logged or edited: pops the ring once more.
  celebrate: number;
  // Goes up when the meals changed elsewhere (Review saved): reload quietly.
  reloadToken?: number;
  // YYYY-MM-DD to open on (a pull to refresh keeps the day being viewed).
  initialDay?: string;
  // Called each time a load finishes (a pull to refresh waits for it).
  onLoaded?: () => void;
  // Opens a food the coach recommended in Review, ready to log.
  onLogFood?: (food: CoachFood) => void;
  // False while the Me tab is shown. This screen stays mounted then.
  active: boolean;
}) {
  const stickyColumn = useStickyColumn<HTMLDivElement>();
  const [selected, setSelected] = useState(() =>
      initialDay && /^\d{4}-\d{2}-\d{2}$/.test(initialDay)
        ? startOfDay(new Date(`${initialDay}T12:00`))
        : startOfDay(new Date()),
    ),
    [meals, setMeals] = useState<Meal[]>([]),
    // The day before the selected one, for "same as yesterday".
    [prevMeals, setPrevMeals] = useState<Meal[]>([]),
    [goals, setGoals] = useState<Goals>(DEFAULT_GOALS),
    // Calories per day for the whole date strip and the selected week.
    [dayKcal, setDayKcal] = useState<{ date: string; kcal: number }[]>([]),
    [streakInfo, setStreakInfo] = useState({ days: 0, freezesUsed: 0, freezesLeft: FREEZES_PER_MONTH }),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [detail, setDetail] = useState<Meal | null>(null),
    [relogging, setRelogging] = useState(false),
    [showEaten, setShowEaten] = useState(false),
    [showMoreNutrients, setShowMoreNutrients] = useState(false),
    // Confirmations go to the app-wide snackbar.
    setNotice = (message: string) => snack(message);
  useSnackError(error);
  const streak = streakInfo.days;
  const [historyOpen, setHistoryOpen] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  // A question to send as soon as the coach opens (from a food in the meal sheet).
  const [coachAsk, setCoachAsk] = useState<string | undefined>();
  const openCoach = (question?: string) => {
    setDetail(null);
    setCoachAsk(question);
    setCoachOpen(true);
  };
  const [plannerOpen, setPlannerOpen] = useState(false);
  const [plannedKey, setPlannedKey] = useState(0); // remounts planned meals after the planner closes
  const [insightDays, setInsightDays] = useState<DayTotals[]>([]);
  const [email, setEmail] = useState("");
  const [avatar, setAvatar] = useState<string | null | undefined>(undefined); // undefined: loading
  const [healthLinked, setHealthLinked] = useState(false);
  const [animatedKcal, setAnimatedKcal] = useState(0);
  // Active energy from Apple Health for the selected day; null when not synced.
  const [burned, setBurned] = useState<{ day: string; kcal: number } | null>(null);
  const [sharing, setSharing] = useState(false);
  const stripRef = useRef<HTMLElement>(null);
  const settleRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCrossedRef = useRef("");
  // True while code (not the finger) scrolls the strip, so those scroll
  // events neither tick nor change the selected day.
  const autoScrollRef = useRef(false);
  const firstScrollRef = useRef(true);
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ""));
    getAvatarUrl()
      .then(setAvatar)
      .catch(() => setAvatar(null));
    hasHealthKey()
      .then(setHealthLinked)
      .catch(() => setHealthLinked(false));
    // Bring the home screen widget's feed up to date when the app opens (new fields, a
    // day that has turned over), not only after a change.
    refreshWidget();
  }, []);
  const targetKcal = useMemo(() => totals(meals.flatMap((m) => m.meal_items)).kcal, [meals]);
  useEffect(() => {
    if (!motionEnabled()) {
      const frame = requestAnimationFrame(() => setAnimatedKcal(targetKcal));
      return () => cancelAnimationFrame(frame);
    }
    let frame = 0;
    let start: number | undefined;
    const from = animatedKcal;
    const animate = (now: number) => {
      if (start === undefined) start = now;
      const progress = Math.min(1, (now - start) / 700);
      const eased = 1 - (1 - progress) ** 3;
      setAnimatedKcal(from + (targetKcal - from) * eased);
      if (progress < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
    // animatedKcal is intentionally read as the previous displayed value at animation start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKcal]);
  const monday = useMemo(() => {
    const d = startOfDay(selected);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d;
  }, [selected]);
  // Each load gets a number; only the newest one may write state. Without this, a slow
  // response for a day swiped past could land under the day now shown.
  const loadId = useRef(0);
  const loadedOnce = useRef(false);
  // The date strip's calories, goals, streak and insights cover a range of days, so
  // switching days inside that range only needs the new day's meals.
  const stripRange = useRef<[number, number] | null>(null);
  const load = useCallback(
    async (opts?: { quiet?: boolean; dayOnly?: boolean }) => {
      const id = ++loadId.current;
      const stale = () => id !== loadId.current;
      // A quiet reload (after an edit, delete or re-log) keeps the numbers on screen
      // instead of blinking the whole hero back to skeletons.
      if (!opts?.quiet || !loadedOnce.current) setLoading(true);
      setError("");
      try {
        const end = new Date(selected);
        end.setDate(end.getDate() + 1);
        const weekEnd = new Date(monday);
        weekEnd.setDate(weekEnd.getDate() + 7);
        const prevStart = new Date(selected);
        prevStart.setDate(prevStart.getDate() - 1);
        const today = startOfDay(new Date()).getTime();
        // The strip shows at least the last 90 days, plus the selected week.
        const stripFrom = Math.min(monday.getTime(), today - 89 * 86400000);
        const stripTo = Math.max(weekEnd.getTime(), today + 86400000);
        const range = stripRange.current;
        const reuse = !!opts?.dayOnly && !!range && stripFrom >= range[0] && stripTo <= range[1];
        // The 14 days behind the insights.
        const insightsEnd = new Date(today + 86400000);
        const insightsStart = new Date(insightsEnd);
        insightsStart.setDate(insightsStart.getDate() - 14);
        const [m, p, rest] = await Promise.all([
          getMeals(selected, end),
          getMeals(prevStart, selected).catch(() => [] as Meal[]),
          reuse
            ? null
            : Promise.all([
                getGoals(),
                getWeekKcal(new Date(stripFrom), new Date(stripTo)),
                getStreakWithFreeze(),
                getDayTotals(insightsStart, insightsEnd),
              ]),
        ]);
        if (stale()) return;
        setMeals(m);
        setPrevMeals(p);
        if (rest) {
          const [g, w, s, insights] = rest;
          setGoals(g);
          setDayKcal(w);
          setStreakInfo(s);
          setInsightDays(insights);
          stripRange.current = [stripFrom, stripTo];
        }
        loadedOnce.current = true;
      } catch (e) {
        if (!stale()) setError(e instanceof Error ? e.message : "Couldn't load your meals.");
      } finally {
        if (!stale()) setLoading(false);
      }
    },
    [selected, monday],
  );
  useEffect(() => {
    // Moving to another day only fetches that day once the dashboard has loaded.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load selected day and dashboard data
    void load(loadedOnce.current ? { dayOnly: true } : undefined);
  }, [load]);
  useEffect(() => {
    if (!loading) onLoaded?.();
  }, [loading, onLoaded]);
  // A meal saved in Review: reload in place, keeping the day, scroll and numbers on screen.
  const lastReload = useRef(reloadToken);
  useEffect(() => {
    if (reloadToken === lastReload.current) return;
    lastReload.current = reloadToken;
    void load({ quiet: true });
  }, [reloadToken, load]);
  useEffect(() => {
    let live = true;
    const key = dayKey(selected);
    const end = new Date(selected);
    end.setDate(end.getDate() + 1);
    getActivity(key, selected, end)
      .then(
        ({ activity }) =>
          live && setBurned(activity?.active_kcal ? { day: key, kcal: activity.active_kcal } : null),
      )
      .catch(() => live && setBurned(null)); // Health sync not set up: no net line
    return () => {
      live = false;
    };
  }, [selected]);
  // Goals can change on the Me tab while this screen stays mounted. Reload them
  // quietly on return, without the loading state.
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current) {
      getGoals()
        .then(setGoals)
        .catch(() => {});
    }
    wasActive.current = active;
  }, [active]);
  // Each meal scored for the plan, against what was eaten before it that day.
  const { plan } = usePlan();
  const [style] = useStyle();
  const mealScores = useMemo(() => scoreDayMeals(meals, goals, plan), [meals, goals, plan]);
  const day = totals(meals.flatMap((m) => m.meal_items)),
    left = goals.goal_kcal - day.kcal;
  // On a bulk, up to 15% over the target is fine and isn't shown in red.
  const overIsBad = plan !== "gain" || left < -goals.goal_kcal * 0.15;
  const selectedIsToday = dayKey(selected) === dayKey(new Date());
  const selectedKey = dayKey(selected);
  useEffect(() => {
    onDayChange?.(selectedIsToday ? undefined : selectedKey);
  }, [onDayChange, selectedIsToday, selectedKey]);
  const kcalByDay = useMemo(() => new Map(dayKcal.map((d) => [d.date, d])), [dayKcal]);
  const week = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const date = new Date(monday);
        date.setDate(date.getDate() + i);
        const key = dayKey(date);
        return kcalByDay.get(key) ?? { date: key, kcal: 0 };
      }),
    [kcalByDay, monday],
  );
  const burnedKcal = burned?.day === dayKey(selected) ? burned.kcal : 0;
  const share = async () => {
    setSharing(true);
    try {
      const result = await shareDayCard(selected, meals, goals);
      if (result === "saved") snack("Image saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't share this day.");
    } finally {
      setSharing(false);
    }
  };
  // iOS keeps a home-screen app in memory overnight. When it comes back on a new day
  // while showing "today", move to the new today so new meals don't land on yesterday.
  const todayRef = useRef(dayKey(new Date()));
  const [todayKey, setTodayKey] = useState(() => dayKey(new Date()));
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== "visible") return;
      const now = dayKey(new Date());
      if (now === todayRef.current) return;
      const prev = todayRef.current;
      todayRef.current = now;
      setTodayKey(now);
      setSelected((current) => (dayKey(current) === prev ? startOfDay(new Date()) : current));
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    window.addEventListener("focus", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
      window.removeEventListener("focus", check);
    };
  }, []);
  const stripDays = useMemo(
    () =>
      Array.from(
        {
          length: Math.max(
            90,
            Math.floor((startOfDay(new Date()).getTime() - startOfDay(selected).getTime()) / 86400000) + 1,
          ),
        },
        (_, i) => {
          const date = startOfDay(new Date());
          date.setDate(
            date.getDate() -
              (Math.max(
                90,
                Math.floor((startOfDay(new Date()).getTime() - startOfDay(selected).getTime()) / 86400000) +
                  1,
              ) -
                1 -
                i),
          );
          return date;
        },
      ),
    // todayKey: rebuild the strip when the date rolls over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selected, todayKey],
  );
  const centerDay = useCallback(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const center = strip.getBoundingClientRect().left + strip.clientWidth / 2;
    const buttons = Array.from(strip.querySelectorAll<HTMLElement>("[data-date]"));
    // At the right end the last days can't reach the centre: that end is today.
    const atEnd = strip.scrollLeft >= strip.scrollWidth - strip.clientWidth - 4;
    const nearest = atEnd
      ? (buttons.at(-1) ?? null)
      : buttons.reduce<HTMLElement | null>(
          (best, button) =>
            !best ||
            Math.abs(button.getBoundingClientRect().left + button.clientWidth / 2 - center) <
              Math.abs(best.getBoundingClientRect().left + best.clientWidth / 2 - center)
              ? button
              : best,
          null,
        );
    if (!nearest) return;
    const key = nearest.dataset.date ?? "";
    if (key && key !== lastCrossedRef.current) {
      lastCrossedRef.current = key;
      play("tick");
      haptic(5);
    }
    return key;
  }, []);
  const scrollToDate = useCallback((date: Date) => {
    const strip = stripRef.current;
    const button = strip?.querySelector<HTMLElement>(`[data-date="${dayKey(date)}"]`);
    if (!strip || !button) return;
    const max = strip.scrollWidth - strip.clientWidth;
    const left = Math.min(max, Math.max(0, button.offsetLeft - (strip.clientWidth - button.offsetWidth) / 2));
    if (Math.abs(strip.scrollLeft - left) < 2) return;
    // Jump on first show; glide afterwards.
    const smooth = motionEnabled() && !firstScrollRef.current;
    firstScrollRef.current = false;
    autoScrollRef.current = true;
    lastCrossedRef.current = dayKey(date);
    strip.scrollTo({ left, behavior: smooth ? "smooth" : "instant" });
    window.setTimeout(() => (autoScrollRef.current = false), smooth ? 700 : 80);
  }, []);
  useEffect(() => {
    scrollToDate(selected);
  }, [scrollToDate, selected]);
  const loggedTypes = new Set(meals.map((meal) => meal.meal_type));
  const hour = new Date().getHours();
  const likelyTypes: MealType[] =
    hour < 11
      ? ["breakfast", "lunch", "snack", "dinner"]
      : hour < 16
        ? ["lunch", "snack", "dinner", "breakfast"]
        : hour < 18
          ? ["snack", "dinner", "breakfast", "lunch"]
          : hour < 23
            ? ["dinner", "snack", "breakfast", "lunch"]
            : ["snack", "breakfast", "lunch", "dinner"];
  const suggestedType = selectedIsToday ? likelyTypes.find((type) => !loggedTypes.has(type)) : undefined;
  const todayTitle = selectedIsToday ? "Today" : selected.toLocaleDateString(undefined, { weekday: "long" });
  // Meal types eaten the day before but not yet on the selected day.
  const repeatable = TYPES.filter(
    (type) => !loggedTypes.has(type) && prevMeals.some((m) => m.meal_type === type),
  ).map((type) => {
    const group = prevMeals.filter((m) => m.meal_type === type);
    return { type, group, kcal: totals(group.flatMap((m) => m.meal_items)).kcal };
  });
  const [repeating, setRepeating] = useState<MealType | null>(null);
  // Copies the day before's meals of a type to the selected day, at the same
  // times (or now, if that time hasn't come yet today).
  const repeatMeals = async (type: MealType, group: Meal[]) => {
    setRepeating(type);
    try {
      let kcal = 0;
      for (const meal of group) {
        const at = new Date(meal.eaten_at);
        at.setFullYear(selected.getFullYear(), selected.getMonth(), selected.getDate());
        kcal += await logAgain(meal, at > new Date() ? undefined : at.toISOString());
      }
      feedback("pop");
      snack(`${titleCase(type)} logged. ${Math.round(kcal)} kcal`);
      await load({ quiet: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't log that meal.");
    } finally {
      setRepeating(null);
    }
  };
  // Removes the meal at once; Undo in the snackbar brings it back.
  const removeMeal = () => {
    if (!detail) return;
    const meal = detail;
    setDetail(null);
    setMeals((current) => current.filter((m) => m.id !== meal.id));
    feedback("tap");
    deleteWithUndo("Meal deleted", () => deleteMeal(meal), {
      onUndo: () =>
        setMeals((current) =>
          current.some((m) => m.id === meal.id)
            ? current
            : [...current, meal].sort((a, b) => b.eaten_at.localeCompare(a.eaten_at)),
        ),
      onDone: () => void load({ quiet: true }),
      onError: (e) => setError(e instanceof Error ? e.message : "Couldn't delete this meal."),
    });
  };
  const relog = async () => {
    if (!detail) return;
    setRelogging(true);
    try {
      const kcal = await logAgain(detail);
      setDetail(null);
      setSelected(startOfDay(new Date()));
      setNotice(`Logged again! ${Math.round(kcal)} kcal`);
      feedback("pop");
      // Moving to today already reloads; reloading here as well used the old day's
      // closure and could race it. Only reload when already on today.
      if (selectedIsToday) await load({ quiet: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't log this meal again.");
    } finally {
      setRelogging(false);
    }
  };
  // What the Minimal screen has that the other layouts show in their own look.
  const extras: DayExtras = {
    healthLinked,
    syncHref: SYNC_SHORTCUT,
    streakText: streakText(streakInfo),
    freezesUsed: streakInfo.freezesUsed,
    onStreak: () => snack(streakText(streakInfo)),
    repeatable: !loading && !error ? repeatable : [],
    repeating,
    onRepeat: (type, group) => void repeatMeals(type, group),
    onShare: () => void share(),
    sharing,
    onRetry: () => void load(),
    celebrate,
  };
  return (
    // Phone: one column. iPad and wider: header and date strip across the
    // top, today's numbers on the left, meals and insights on the right.
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 px-4 pb-[calc(7.5rem+env(safe-area-inset-bottom))] pt-5 md:grid md:max-w-5xl md:grid-cols-2 md:content-start md:items-start md:gap-x-8 md:gap-y-5 md:px-8 md:pt-8">
      {style === "raw" ? (
        <RawDay
          selected={selected}
          onSelect={(date) => setSelected(startOfDay(date))}
          week={week}
          meals={meals}
          goals={goals}
          mealScores={mealScores}
          loading={loading}
          error={error}
          overIsBad={overIsBad}
          goalLabel={plan === "gain" ? "Target" : "Budget"}
          burnedKcal={burnedKcal}
          streak={streak}
          suggestedType={suggestedType}
          insightDays={insightDays}
          avatar={avatar}
          email={email}
          onOpenMe={onOpenMe}
          onOpenHistory={() => setHistoryOpen(true)}
          onOpenMeal={(meal) => setDetail(meal)}
          onSnap={onSnap}
          onType={onType}
          onAddMeal={onAddMeal}
          onAskCoach={() => openCoach()}
          onPlanMeals={() => setPlannerOpen(true)}
          onLogged={(kcal) => {
            snack(`Logged! ${Math.round(kcal)} kcal`);
            void load({ quiet: true });
          }}
          plannedKey={plannedKey}
          extras={extras}
        />
      ) : style === "vivid" ? (
        <VividDay
          selected={selected}
          onSelect={(date) => setSelected(startOfDay(date))}
          week={week}
          meals={meals}
          goals={goals}
          mealScores={mealScores}
          loading={loading}
          error={error}
          overIsBad={overIsBad}
          goalLabel={plan === "gain" ? "Target" : "Budget"}
          burnedKcal={burnedKcal}
          streak={streak}
          suggestedType={suggestedType}
          insightDays={insightDays}
          avatar={avatar}
          email={email}
          onOpenMe={onOpenMe}
          onOpenHistory={() => setHistoryOpen(true)}
          onOpenMeal={(meal) => setDetail(meal)}
          onSnap={onSnap}
          onType={onType}
          onAddMeal={onAddMeal}
          onAskCoach={() => openCoach()}
          onPlanMeals={() => setPlannerOpen(true)}
          onLogged={(kcal) => {
            snack(`Logged! ${Math.round(kcal)} kcal`);
            void load({ quiet: true });
          }}
          plannedKey={plannedKey}
          extras={extras}
        />
      ) : style === "glow" ? (
        <GlowDay
          selected={selected}
          onSelect={(date) => setSelected(startOfDay(date))}
          week={week}
          meals={meals}
          goals={goals}
          mealScores={mealScores}
          loading={loading}
          error={error}
          overIsBad={overIsBad}
          goalLabel={plan === "gain" ? "Target" : "Budget"}
          burnedKcal={burnedKcal}
          streak={streak}
          suggestedType={suggestedType}
          insightDays={insightDays}
          avatar={avatar}
          email={email}
          onOpenMe={onOpenMe}
          onOpenHistory={() => setHistoryOpen(true)}
          onOpenMeal={(meal) => setDetail(meal)}
          onSnap={onSnap}
          onType={onType}
          onAddMeal={onAddMeal}
          onAskCoach={() => openCoach()}
          onPlanMeals={() => setPlannerOpen(true)}
          onLogged={(kcal) => {
            snack(`Logged! ${Math.round(kcal)} kcal`);
            void load({ quiet: true });
          }}
          plannedKey={plannedKey}
          extras={extras}
        />
      ) : (
        <>
          <header className="flex items-center justify-between md:col-span-2">
            <button
              aria-label="Open profile"
              onClick={onOpenMe}
              className="h-11 w-11 overflow-hidden rounded-full bg-[#FDE8DC] text-lg font-bold text-[#F26B1D]"
            >
              <Avatar url={avatar} initial={email.slice(0, 1).toUpperCase() || "•"} />
            </button>
            <div className="flex items-center gap-2">
              {healthLinked && (
                // Runs the Apple Health shortcut; the Activity card reloads when the app comes back.
                <a
                  href={SYNC_SHORTCUT}
                  aria-label="Sync Apple Health now"
                  className="icon-btn"
                  onClick={() => haptic()}
                >
                  <Icon name="refresh" />
                </a>
              )}
              <button aria-label="Browse history" className="icon-btn" onClick={() => setHistoryOpen(true)}>
                <Icon name="calendar" />
              </button>
            </div>
          </header>
          <div className="md:col-span-2">
            <p className="text-sm text-muted">
              {prettyDate(selected)}
              {streak > 0 && (
                <button
                  type="button"
                  onClick={() => snack(streakText(streakInfo))}
                  className="ml-2 inline-flex items-center gap-1 rounded-full bg-surface px-2 py-1 text-xs font-bold"
                  aria-label={streakText(streakInfo)}
                >
                  <Icon name="flame" size={14} filled className="text-brand" />
                  {streak}
                  {streakInfo.freezesUsed > 0 && (
                    <>
                      <Icon name="snowflake" size={13} className="ml-0.5 text-sky-500" />
                      {streakInfo.freezesUsed}
                    </>
                  )}
                </button>
              )}
            </p>
            <h1 className="text-[34px] font-black leading-tight tracking-tight">{todayTitle}</h1>
          </div>
          <nav
            ref={stripRef}
            aria-label="Choose a day"
            // Left padding lets the oldest day reach the centre. Today sits flush
            // at the right end; scrolled fully right always means today.
            className="card flex snap-x snap-mandatory gap-1 overflow-x-auto py-2 pl-[calc(50%-27px)] pr-2 [scrollbar-width:none] md:col-span-2 [&::-webkit-scrollbar]:hidden"
            onScroll={() => {
              if (autoScrollRef.current) return;
              const key = centerDay();
              if (settleRef.current) clearTimeout(settleRef.current);
              settleRef.current = setTimeout(() => {
                if (autoScrollRef.current) return;
                const settledKey = centerDay() ?? key;
                if (settledKey && settledKey !== dayKey(selected)) {
                  const [year, month, date] = settledKey.split("-").map(Number);
                  setSelected(new Date(year, month - 1, date));
                }
              }, 120);
            }}
            onClickCapture={(event) => {
              const target = (event.target as HTMLElement).closest<HTMLElement>("[data-date]");
              if (!target) return;
              const [year, month, date] = (target.dataset.date ?? "").split("-").map(Number);
              if (year) {
                feedback("tap");
                setSelected(new Date(year, month - 1, date));
                scrollToDate(new Date(year, month - 1, date));
              }
            }}
          >
            {stripDays.map((date) => {
              const key = dayKey(date),
                entry = kcalByDay.get(key),
                pct = Math.min(1, (entry?.kcal ?? 0) / Math.max(1, goals.goal_kcal)),
                // Same rule as the week chart: more than 5% over the daily budget.
                over = (entry?.kcal ?? 0) > goals.goal_kcal * 1.05,
                isSelected = key === dayKey(selected);
              return (
                <button
                  key={key}
                  data-date={key}
                  aria-label={`${date.toLocaleDateString(undefined, {
                    weekday: "long",
                    month: "short",
                    day: "numeric",
                  })}${over ? ", over budget" : ""}`}
                  aria-pressed={isSelected}
                  className={`min-w-[54px] min-h-[68px] snap-center flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl text-xs ${isSelected ? "bg-ink text-[var(--ink-fg)]" : "text-muted hover:bg-surface-2"}`}
                >
                  <span className="font-semibold">
                    {date.toLocaleDateString(undefined, { weekday: "narrow" })}
                  </span>
                  <span className={`text-base tabular-nums ${isSelected ? "" : "text-foreground"}`}>
                    {date.getDate()}
                  </span>
                  <DayRing pct={pct} over={over} />
                </button>
              );
            })}
          </nav>
          <div ref={stickyColumn} className="flex sticky-column min-w-0 flex-col gap-4">
            {loading ? (
              <>
                <section className="only-classic card space-y-4 p-5" aria-busy="true">
                  <Skeleton className="mx-auto h-24 w-48" />
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-3 w-2/3 mx-auto" />
                </section>
                {/* Same shapes as the Minimal hero: status line, big number, progress bar, bento tiles. */}
                <section className="only-minimal w-full" aria-busy="true" aria-label="Loading your day">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="mt-2 h-3 w-36" />
                  <Skeleton className="mt-6 h-20 w-56 rounded-2xl" />
                  <Skeleton className="mt-3 h-3 w-20" />
                  <Skeleton className="mt-4 h-1.5 w-full rounded-full" />
                  <div className="mt-5 grid grid-cols-2 gap-2.5">
                    <Skeleton className="col-span-2 h-28 rounded-3xl" />
                    <Skeleton className="row-span-2 h-[12.5rem] rounded-3xl" />
                    <Skeleton className="h-24 rounded-3xl" />
                    <Skeleton className="h-24 rounded-3xl" />
                  </div>
                </section>
              </>
            ) : error ? (
              // A failed load must not look like an empty day.
              <section className="card flex flex-col items-center gap-3 p-6 text-center" role="alert">
                <Icon name="warning" size={32} className="text-muted" />
                <p className="font-bold">Couldn&apos;t load this day</p>
                <p className="text-sm text-muted">Check your connection, then try again.</p>
                <button onClick={() => void load()} className="btn-primary min-h-11 px-6 text-sm">
                  Retry
                </button>
              </section>
            ) : (
              <section
                key={dayKey(selected)}
                className="appear flex flex-col items-center gap-4"
                aria-label="Daily progress"
              >
                <MinimalHero
                  kcal={day.kcal}
                  left={left}
                  goals={goals}
                  protein={day.protein_g}
                  carbs={day.carbs_g}
                  fat={day.fat_g}
                  showEaten={showEaten}
                  onFlip={() => setShowEaten((v) => !v)}
                  animatedKcal={animatedKcal}
                  overIsBad={overIsBad}
                  goalLabel={plan === "gain" ? "Target" : "Budget"}
                />
                <button
                  onClick={() => setShowEaten((v) => !v)}
                  aria-pressed={showEaten}
                  aria-label={`Show ${showEaten ? "calories left" : "calories eaten"}`}
                  className="only-classic rounded-3xl"
                >
                  <Gauge
                    key={`gauge-${celebrate}`}
                    value={day.kcal}
                    goal={goals.goal_kcal}
                    overIsBad={overIsBad}
                    className={celebrate > 0 ? "ring-pop" : ""}
                  >
                    <div className="text-[56px] font-black leading-none tabular-nums">
                      {Math.round(showEaten ? animatedKcal : Math.abs(goals.goal_kcal - animatedKcal))}
                    </div>
                    <div
                      className={`text-sm font-semibold ${!showEaten && left < 0 && overIsBad ? "text-danger" : "text-muted"}`}
                    >
                      {showEaten ? "kcal eaten" : left >= 0 ? "kcal left" : "kcal over"}
                    </div>
                    <div className="mt-1 text-xs font-semibold text-muted">
                      {plan === "gain" ? "Target" : "Budget"}: {goals.goal_kcal.toLocaleString()} kcal
                    </div>
                  </Gauge>
                </button>
                {burnedKcal > 0 && (
                  <p
                    className="flex w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-muted tabular-nums md:justify-start"
                    aria-label={`Burned ${Math.round(burnedKcal)} kcal, net ${Math.round(day.kcal - burnedKcal)} kcal`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <Icon name="flame" size={16} filled className="text-brand" />
                      Burned{" "}
                      <b className="font-semibold text-foreground">
                        {Math.round(burnedKcal).toLocaleString()}
                      </b>
                    </span>
                    <span aria-hidden>·</span>
                    <span>
                      Net{" "}
                      <b className="font-semibold text-foreground">
                        {Math.round(day.kcal - burnedKcal).toLocaleString()}
                      </b>{" "}
                      kcal
                    </span>
                  </p>
                )}
                <div className="only-classic grid w-full grid-cols-3 gap-2">
                  <div className="card p-3">
                    <MacroRing
                      label="Protein"
                      value={day.protein_g}
                      goal={goals.goal_protein_g}
                      color="var(--protein)"
                    />
                  </div>
                  <div className="card p-3">
                    <MacroRing
                      label="Carbs"
                      value={day.carbs_g}
                      goal={goals.goal_carbs_g}
                      color="var(--carbs)"
                    />
                  </div>
                  <div className="card p-3">
                    <MacroRing label="Fat" value={day.fat_g} goal={goals.goal_fat_g} color="var(--fat)" />
                  </div>
                </div>
                {selectedIsToday && <ProteinPace eaten={day.protein_g} goal={goals.goal_protein_g} />}
                <div className="card w-full p-3">
                  <button
                    type="button"
                    aria-expanded={showMoreNutrients}
                    onClick={() => {
                      play("toggle");
                      setShowMoreNutrients((value) => !value);
                    }}
                    className="flex min-h-8 w-full items-center gap-2 text-sm font-semibold"
                  >
                    <Icon name="bars" />
                    <span className="flex-1 text-left">More nutrients</span>
                    <Icon
                      name="chevron-down"
                      size={18}
                      className={`transition-transform ${showMoreNutrients ? "rotate-180" : ""}`}
                    />
                  </button>
                  {showMoreNutrients && (
                    <div className="grid grid-cols-3 gap-2 pt-3 text-center text-xs text-muted tabular-nums">
                      <span>
                        Fiber
                        <br />
                        <b className="text-foreground">{Math.round(day.fiber_g)} g</b>
                      </span>
                      <span>
                        Sugar
                        <br />
                        <b className="text-foreground">{Math.round(day.sugar_g)} g</b>
                      </span>
                      <span>
                        Sodium
                        <br />
                        <b className="text-foreground">{Math.round(day.sodium_mg)} mg</b>
                      </span>
                    </div>
                  )}
                </div>
              </section>
            )}
            {selectedIsToday && <FastingCard />}
            <WaterCard key={`water-${dayKey(selected)}`} day={dayKey(selected)} />
            <CaffeineCard
              key={`caffeine-${dayKey(selected)}`}
              day={dayKey(selected)}
              start={selected}
              isToday={selectedIsToday}
              meals={meals}
            />
            {!loading && !error && <MicrosCard meals={meals} />}
            <ActivityCard key={`activity-${dayKey(selected)}`} day={dayKey(selected)} start={selected} />
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            {selectedIsToday && !loading && (
              <WeeklySummary goals={goals} onSelectDay={(date) => setSelected(startOfDay(date))} />
            )}
            <button
              className="btn-primary flex min-h-14 w-full items-center justify-center gap-2 rounded-full text-base"
              onClick={onAddMeal}
            >
              <Icon name="plus" size={20} />
              Add a meal
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => openCoach()}
                className="btn-secondary inline-flex min-h-11 items-center justify-center gap-2 text-sm"
              >
                <Icon name="sparkle" size={18} />
                Ask coach
              </button>
              <button
                type="button"
                onClick={() => setPlannerOpen(true)}
                className="btn-secondary inline-flex min-h-11 items-center justify-center gap-2 text-sm"
              >
                <Icon name="calendar" size={18} />
                Plan meals
              </button>
            </div>
            {selectedIsToday && !loading && !error && (
              <FitsToday
                kcalLeft={left}
                proteinLeft={goals.goal_protein_g - day.protein_g}
                mealType={suggestedType}
                onLogged={(kcal) => {
                  snack(`Logged! ${Math.round(kcal)} kcal`);
                  void load({ quiet: true });
                }}
              />
            )}
            <PlannedMeals
              key={`planned-${dayKey(selected)}-${plannedKey}`}
              day={dayKey(selected)}
              onLogged={(kcal) => {
                snack(`Logged! ${Math.round(kcal)} kcal`);
                void load({ quiet: true });
              }}
            />
            <section
              key={`meals-${dayKey(selected)}`}
              className="appear flex flex-col gap-3"
              aria-label="Meals"
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-xl font-extrabold">
                  Meals
                  {!loading &&
                    (() => {
                      // The day as a whole, scored like a single food (calorie-weighted).
                      const dayRating = rateMeal(
                        meals.flatMap((m) => m.meal_items),
                        goals,
                        "day",
                      );
                      return dayRating ? (
                        <span className="text-sm font-semibold text-muted">
                          <span className="sr-only">Day score</span>
                          <RatingChip rating={dayRating} full />
                        </span>
                      ) : null;
                    })()}
                </h2>
                {!loading && meals.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void share()}
                    disabled={sharing}
                    className="btn-ghost inline-flex min-h-11 items-center gap-1.5 px-3 text-sm font-semibold"
                  >
                    <Icon name="share" size={18} />
                    {sharing ? "Preparing…" : "Share day"}
                  </button>
                )}
              </div>
              {loading ? (
                <>
                  {[1, 2].map((n) => (
                    <Skeleton key={n} className="h-20 w-full rounded-3xl" />
                  ))}
                </>
              ) : null}
              {!loading && !error && repeatable.length > 0 && (
                <div className="flex flex-wrap gap-2" aria-label="Same as yesterday">
                  {repeatable.map(({ type, group, kcal }) => (
                    <button
                      key={type}
                      type="button"
                      disabled={repeating !== null}
                      onClick={() => void repeatMeals(type, group)}
                      className="chip inline-flex items-center gap-1.5 normal-case"
                    >
                      <Icon name="refresh" size={16} style={{ color: `var(--meal-${type})` }} />
                      {repeating === type ? "Logging…" : `Same ${type} as yesterday`}
                      <span className="tabular-nums text-muted">{Math.round(kcal)}</span>
                    </button>
                  ))}
                </div>
              )}
              {loading ? null : meals.length === 0 && !error ? (
                <div className="card p-6 text-center">
                  <Icon name="meal" size={32} className="mx-auto text-muted" />
                  <p className="mt-2 font-bold">A fresh start for today</p>
                </div>
              ) : null}
              {!loading &&
                TYPES.filter((type) => loggedTypes.has(type)).map((type) => {
                  const group = meals.filter((m) => m.meal_type === type);
                  return (
                    <div key={type} className="space-y-2">
                      <h3 className="flex items-center gap-2 px-1 text-xs font-bold uppercase tracking-wider text-muted">
                        <span
                          className="size-2 rounded-full"
                          style={{ background: `var(--meal-${type})` }}
                          aria-hidden
                        />
                        <span style={{ color: `var(--meal-${type})` }}>{titleCase(type)}</span>
                        <span className="ml-auto tabular-nums normal-case tracking-normal">
                          {Math.round(totals(group.flatMap((m) => m.meal_items)).kcal).toLocaleString()} kcal
                        </span>
                      </h3>
                      {group.length > 0 &&
                        group.map((m) => {
                          const t = totals(m.meal_items);
                          return (
                            <button
                              key={m.id}
                              onClick={() => {
                                setDetail(m);
                              }}
                              className="card relative isolate flex min-h-20 w-full items-center gap-3 overflow-hidden p-3 text-left"
                            >
                              {m.photo_url && (
                                // The meal photo, blurred, washes the card in its colours.
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={m.photo_url}
                                  alt=""
                                  aria-hidden
                                  decoding="async"
                                  className="pointer-events-none absolute inset-0 -z-10 size-full scale-125 object-cover opacity-20 blur-2xl saturate-150 dark:opacity-30"
                                />
                              )}
                              <span
                                className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl text-2xl"
                                style={{
                                  background: m.photo_url
                                    ? "var(--surface-2)"
                                    : `color-mix(in srgb, var(--meal-${m.meal_type}) 16%, var(--surface-2))`,
                                }}
                                aria-label={m.photo_url ? "Meal photo" : "Manual meal"}
                              >
                                {m.photo_url ? (
                                  <MealPhoto url={m.photo_url} />
                                ) : (
                                  <Icon
                                    name="meal"
                                    size={24}
                                    style={{ color: `var(--meal-${m.meal_type})` }}
                                  />
                                )}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate font-bold">
                                  {m.title || m.meal_items.map((i) => i.name).join(", ") || "Meal"}
                                </span>
                                <span className="flex items-center gap-1.5 text-xs text-muted">
                                  {new Date(m.eaten_at).toLocaleTimeString([], {
                                    hour: "numeric",
                                    minute: "2-digit",
                                  })}
                                  {(() => {
                                    const rating = mealScores.get(m);
                                    return rating ? <RatingChip rating={rating} /> : null;
                                  })()}
                                </span>
                                <span className="mt-1 flex gap-1.5 text-xs font-bold tabular-nums">
                                  <MacroPill label="P" grams={t.protein_g} color="var(--protein)" />
                                  <MacroPill label="C" grams={t.carbs_g} color="var(--carbs)" />
                                  <MacroPill label="F" grams={t.fat_g} color="var(--fat)" />
                                </span>
                              </span>
                              <span className="shrink-0 text-lg font-black text-brand tabular-nums">
                                {Math.round(t.kcal)}
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  );
                })}
            </section>
            {!loading && !error && (
              <WeekChart
                week={week}
                goal={goals.goal_kcal}
                selected={dayKey(selected)}
                today={dayKey(new Date())}
                onSelect={(key) => {
                  const [year, month, date] = key.split("-").map(Number);
                  feedback("tap");
                  setSelected(new Date(year, month - 1, date));
                }}
              />
            )}
            {!loading && (
              <div key={`insights-${dayKey(selected)}`} className="appear">
                <Insights days={insightDays} goals={goals} />
              </div>
            )}
            {!loading && suggestedType && (
              <section
                className="card flex items-center justify-between gap-3 p-4"
                aria-label="Meal suggestion"
              >
                <p className="font-bold">Time for {suggestedType}?</p>
                <div className="flex shrink-0 gap-2">
                  <button
                    onClick={() => onSnap(suggestedType)}
                    className="btn-primary inline-flex min-h-11 items-center gap-1.5 px-3 text-sm"
                  >
                    <Icon name="camera" size={18} />
                    Snap it
                  </button>
                  <button
                    onClick={() => onType(suggestedType)}
                    className="btn-secondary inline-flex min-h-11 items-center gap-1.5 px-3 text-sm"
                  >
                    <Icon name="pencil" size={18} />
                    Type
                  </button>
                </div>
              </section>
            )}
          </div>
        </>
      )}
      <Sheet
        open={!!detail}
        onClose={() => setDetail(null)}
        title={detail?.title || detail?.meal_items.map((i) => i.name).join(", ") || "Meal details"}
      >
        {detail && (
          <div className="max-h-[70vh] space-y-4 overflow-y-auto pb-2">
            {detail.note && <p className="text-sm text-muted">{detail.note}</p>}
            {detail.photo_url && (
              <div className="relative h-44 overflow-hidden rounded-2xl bg-surface-2">
                <MealPhoto url={detail.photo_url} spinner="size-8" />
              </div>
            )}
            <p className="text-sm text-muted">
              {titleCase(detail.meal_type)} ·{" "}
              {new Date(detail.eaten_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
            </p>
            {(() => {
              const score = mealScores.get(detail) ?? null;
              return score ? (
                <p className="flex items-center gap-2 text-sm text-muted">
                  <RatingChip rating={score} full />
                  <span className="min-w-0 flex-1">
                    For {PLAN_FOR[plan]}
                    {score.reasons.length ? `: ${score.reasons.join(", ").toLowerCase()}` : ""}
                  </span>
                </p>
              ) : null;
            })()}
            <div className="space-y-2">
              {detail.meal_items.map((i) => {
                const rating = rateFood(i, goals);
                return (
                  <button
                    key={i.id}
                    type="button"
                    className="flex w-full items-center gap-2 text-left text-sm"
                    onClick={() =>
                      openCoach(
                        `How does the ${i.name} (${Math.round(i.grams)} g) fit my plan, and why ${rating.score}/10?`,
                      )
                    }
                    aria-label={`Ask the coach about ${i.name}`}
                  >
                    <span className="min-w-0 flex-1">
                      {i.name} <span className="text-muted">{Math.round(i.grams)} g</span>
                    </span>
                    <RatingChip rating={rating} />
                    <b className="tabular-nums">{Math.round(i.kcal)} kcal</b>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="btn-secondary min-h-11 w-full text-sm"
              onClick={() => {
                const names = detail.meal_items.map((i) => i.name).join(", ");
                const score = mealScores.get(detail);
                openCoach(
                  score && score.score <= 5
                    ? `My ${detail.meal_type} (${names}) scored ${score.score}/10 for ${PLAN_FOR[plan]}. What's a better swap I'd still enjoy, with rough kcal and protein?`
                    : `Rate this ${detail.meal_type}: ${names}. How does it fit my plan today?`,
                );
              }}
            >
              {(mealScores.get(detail)?.score ?? 10) <= 5
                ? "Ask coach for a better swap"
                : "Ask coach about this meal"}
            </button>
            {(() => {
              const t = totals(detail.meal_items);
              return (
                <div className="grid grid-cols-2 gap-2 rounded-2xl bg-surface-2 p-3 text-sm">
                  {[
                    ["Calories", `${Math.round(t.kcal)} kcal`],
                    ["Protein", `${Math.round(t.protein_g)} g`],
                    ["Carbs", `${Math.round(t.carbs_g)} g`],
                    ["Fat", `${Math.round(t.fat_g)} g`],
                    ["Fiber", `${Math.round(t.fiber_g)} g`],
                    ["Sugar", `${Math.round(t.sugar_g)} g`],
                    ["Sodium", `${Math.round(t.sodium_mg)} mg`],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <span className="text-muted">{label}</span>
                      <b className="ml-1">{value}</b>
                    </div>
                  ))}
                </div>
              );
            })()}
            <MealAdjust
              key={detail.id}
              meal={detail}
              onSaved={(message) => {
                setDetail(null);
                snack(message);
                void load({ quiet: true });
              }}
            />
            <button
              className="btn-secondary w-full"
              onClick={() => {
                const meal = detail;
                setDetail(null);
                onEditMeal?.(meal);
              }}
            >
              Edit items
            </button>
            <button
              className="btn-secondary w-full"
              onClick={async () => {
                try {
                  await saveFavorite(detail);
                  setNotice("Saved to favourites");
                  feedback("pop");
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Couldn't save favourite.");
                }
              }}
            >
              Save as favourite
            </button>
            <button
              className="btn-secondary flex w-full items-center justify-center gap-2"
              disabled={relogging}
              onClick={() => void relog()}
            >
              <Icon name="refresh" size={18} />
              {relogging ? "Logging…" : "Log again today"}
            </button>
            <button className="min-h-11 w-full font-semibold text-danger" onClick={removeMeal}>
              Delete meal
            </button>
          </div>
        )}
      </Sheet>
      <History
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        onSelect={(date) => setSelected(startOfDay(date))}
        goal={goals.goal_kcal}
      />
      {coachOpen && (
        <Coach
          open
          initialQuestion={coachAsk}
          onClose={() => setCoachOpen(false)}
          onLogFood={
            onLogFood &&
            ((food) => {
              setCoachOpen(false);
              onLogFood(food);
            })
          }
        />
      )}
      {plannerOpen && (
        <Planner
          open
          onClose={() => {
            setPlannerOpen(false);
            setPlannedKey((k) => k + 1);
          }}
        />
      )}
    </main>
  );
}
