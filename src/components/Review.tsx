"use client";

import { feedback } from "@/lib/feedback";
import { useEffect, useMemo, useRef, useState } from "react";
import { getDayTotals, saveMeal, saveMealWithPhoto, type Goals, type Meal } from "@/lib/data";
import { PLAN_FOR, rateFood, scoreMeal, useRatingGoals } from "@/lib/rating";
import { usePlan } from "@/lib/goalPlan";
import { createPortal } from "react-dom";
import Coach from "@/components/Coach";
import RatingChip from "@/components/ui/RatingChip";
import { analyzePhoto, AnalysisError } from "@/lib/analyze";
import type { MealType } from "@/components/ui/types";
import Icon, { type IconName } from "@/components/ui/Icon";
import FoodSearch from "@/components/FoodSearch";
import QuickAdd from "@/components/QuickAdd";
import { AnalyzingScreen } from "@/components/Analyzing";
import { BottomSheet, PhotoStage, useSheet } from "@/components/PhotoSheet";
import { useViewport } from "@/lib/useViewport";
import { applyFood } from "@/lib/foods";
import {
  type Analysis,
  type DraftItem,
  type NutrientKey,
  rescale,
  MAX_GRAMS,
  defaultPieceGrams,
  emptyItem,
  round1,
  setNutrient,
  toDraft,
  totals,
  UNITS,
} from "@/lib/nutrition";
import { useSnackError } from "@/lib/snackbar";
import { lockScroll } from "@/lib/scrollLock";

function guessMealType(d = new Date()): MealType {
  const h = d.getHours();
  if (h < 11) return "breakfast";
  if (h < 16) return "lunch";
  if (h >= 18 && h < 23) return "dinner";
  return "snack";
}

const EXTRA_FIELDS: { key: NutrientKey; label: string; unit: string }[] = [
  { key: "kcal", label: "Calories", unit: "kcal" },
  { key: "protein_g", label: "Protein", unit: "g" },
  { key: "carbs_g", label: "Carbs", unit: "g" },
  { key: "fat_g", label: "Fat", unit: "g" },
  { key: "fiber_g", label: "Fiber", unit: "g" },
  { key: "sugar_g", label: "Sugar", unit: "g" },
  { key: "sodium_mg", label: "Sodium", unit: "mg" },
];

const dayOf = (date: Date) => date.toLocaleDateString("en-CA");
const shiftDay = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return dayOf(new Date(y, m - 1, d + n));
};
// Usual time for a meal logged to an earlier day, as [hour, minute].
const MEAL_TIME: Record<MealType, [number, number]> = {
  breakfast: [8, 30],
  lunch: [13, 0],
  snack: [16, 30],
  dinner: [20, 0],
};

// When a meal is saved: now for a new meal today; the meal's usual time on
// an earlier day; for an edit, its own time, moved to the chosen day.
function eatenAt(day: string, mealType: MealType, editMeal?: Meal): string | undefined {
  const [y, m, d] = day.split("-").map(Number);
  if (editMeal) {
    const old = new Date(editMeal.eaten_at);
    if (dayOf(old) === day) return editMeal.eaten_at;
    return new Date(y, m - 1, d, old.getHours(), old.getMinutes()).toISOString();
  }
  if (day === dayOf(new Date())) return undefined;
  const [h, min] = MEAL_TIME[mealType];
  return new Date(y, m - 1, d, h, min).toISOString();
}

export default function Review({
  photo,
  day: initialDay,
  mealType: initialMealType,
  editMeal,
  prefill,
  analysis: readyAnalysis,
  saveKey,
  onSaveForLater,
  onDiscard,
  onClose,
}: {
  photo: Blob | null;
  day?: string; // YYYY-MM-DD to log to; today when not given
  mealType?: MealType;
  editMeal?: Meal;
  prefill?: { title: string; items: DraftItem[] };
  // A queued photo that was already analysed in the background.
  analysis?: Analysis;
  // Keeps the photo to analyse again later. Resolves false if it couldn't be kept.
  // Gets the day chosen here, so the saved photo logs to the same day later.
  onSaveForLater?: (day: string) => Promise<boolean>;
  // Once-only save id for a new meal (a queued photo passes its own id, so it can
  // never be logged twice). Made here when not given.
  saveKey?: string;
  // A queued photo: drop it without logging (already logged another way).
  onDiscard?: () => void;
  onClose: (saved: boolean, kcal?: number) => void;
}) {
  const [items, setItems] = useState<DraftItem[]>(() =>
    editMeal
      ? editMeal.meal_items.map((i) => toDraft({ ...i, box: null, confidence: 1 }, "manual"))
      : readyAnalysis
        ? readyAnalysis.items.map((i) => toDraft(i, "photo"))
        : (prefill?.items ?? []),
  );
  const [title, setTitle] = useState(editMeal?.title ?? readyAnalysis?.meal_title ?? prefill?.title ?? "");
  // The title follows the item names: it keeps the photo's or saved title until an item
  // is renamed, added or removed, then reads from the names ("Rice and sambar"). A title
  // typed here stays as typed. A saved title on a meal without a photo that doesn't match
  // its names counts as typed too, since it was most likely written by hand.
  const [customTitle, setCustomTitle] = useState(() => {
    if (!editMeal?.title) return false;
    if (editMeal.photo_path) return false;
    return !sameTitle(editMeal.title, titleFromNames(editMeal.meal_items.map((i) => i.name)));
  });
  const [titleNames, setTitleNames] = useState(() => namesKey(items));
  const shownTitle = customTitle
    ? title
    : namesKey(items) === titleNames
      ? title
      : titleFromNames(items.map((i) => i.name)) || title;
  const editTitle = (value: string) => {
    setTitle(value);
    // Clearing the field hands the title back to the item names.
    setCustomTitle(value.trim() !== "");
    setTitleNames(value.trim() ? namesKey(items) : "");
  };
  const [note, setNote] = useState(editMeal?.note ?? "");
  const [mealType, setMealType] = useState<MealType>(
    editMeal?.meal_type ?? initialMealType ?? guessMealType(),
  );
  // Every save of this new meal sends the same id, so a retry after a dropped
  // connection can't log it twice.
  const [clientId] = useState(() => saveKey ?? crypto.randomUUID());
  const today = dayOf(new Date());
  const [day, setDay] = useState(() =>
    editMeal ? dayOf(new Date(editMeal.eaten_at)) : initialDay && initialDay < today ? initialDay : today,
  );
  const [status, setStatus] = useState<"analyzing" | "ready" | "saving">(
    photo && !editMeal && !prefill && !readyAnalysis ? "analyzing" : "ready",
  );
  const [error, setError] = useState("");
  const [analysisFailed, setAnalysisFailed] = useState(false);
  // Errors show in the snackbar; a failed analysis offers Retry there, and a
  // photo with no food offers adding items by hand.
  useSnackError(
    error,
    analysisFailed
      ? { label: "Retry", onClick: () => void analyze(note) }
      : error.includes("No food")
        ? { label: "Add by hand", onClick: () => addManual() }
        : undefined,
  );
  const uploadedPhotoUrl = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  const photoUrl = uploadedPhotoUrl ?? editMeal?.photo_url ?? null;
  const started = useRef(false);
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});
  const [highlight, setHighlight] = useState("");
  const [expandedItem, setExpandedItem] = useState<string | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const view = useViewport();
  const ratingGoals = useRatingGoals();
  const sheet = useSheet(view.h);

  useEffect(
    () => () => {
      if (uploadedPhotoUrl) URL.revokeObjectURL(uploadedPhotoUrl);
    },
    [uploadedPhotoUrl],
  );

  // The photo view is a fixed full-screen layout: stop the page behind it scrolling.
  useEffect(() => {
    if (!photoUrl) return;
    return lockScroll();
  }, [photoUrl]);

  // Tapping a pin opens that item in the sheet and scrolls it into view.
  function focusItem(key: string) {
    setExpandedItem(key);
    setHighlight(key);
    if (sheet.snap === "peek") sheet.setSnap("half");
    window.setTimeout(
      () => cardRefs.current[key]?.scrollIntoView({ behavior: "smooth", block: "nearest" }),
      320,
    );
    window.setTimeout(() => setHighlight(""), 1500);
  }

  async function analyze(withNote: string) {
    if (!photo) return;
    setStatus("analyzing");
    setError("");
    setAnalysisFailed(false);
    try {
      const analysis = await analyzePhoto(photo, withNote);
      if (!analysis.is_food) setError("No food spotted. Add items by hand or retake.");
      setTitle(analysis.meal_title);
      setTitleNames(
        namesKey([...items.filter((i) => i.source === "manual"), ...analysis.items.map((i) => ({ name: i.name }))]),
      );
      // Keep manual items; replace only the previous photo guesses.
      setItems((prev) => [
        ...prev.filter((i) => i.source === "manual"),
        ...analysis.items.map((i) => toDraft(i, "photo")),
      ]);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Analysis failed.";
      // Connection or busy AI: keep the photo so the app analyses it later.
      const kept = e instanceof AnalysisError && e.retryable && (await onSaveForLater?.(day));
      setError(
        kept
          ? `${message} Photo saved. The app will analyse it automatically when it can, and let you know.`
          : message,
      );
      setAnalysisFailed(true);
    } finally {
      setStatus("ready");
    }
  }

  useEffect(() => {
    if (photo && !editMeal && !prefill && !readyAnalysis && !started.current) {
      started.current = true;
      void analyze("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo]);

  function update(key: string, fn: (i: DraftItem) => DraftItem) {
    setItems((prev) => prev.map((i) => (i.key === key ? fn(i) : i)));
  }

  function addManual() {
    const item = emptyItem();
    setItems((prev) => [...prev, item]);
    setExpandedItem(item.key);
  }

  // Items from the quick-add box: added collapsed, the last one flashes.
  function addQuick(added: DraftItem[], suggestedTitle?: string) {
    setItems((prev) => [...prev, ...added]);
    if (suggestedTitle && !title && !customTitle) {
      setTitle(suggestedTitle);
      setTitleNames(namesKey([...items, ...added]));
    }
    const last = added.at(-1)?.key;
    if (!last) return;
    setHighlight(last);
    window.setTimeout(() => setHighlight(""), 1500);
  }

  function addFat(name: string, kcal: number, fat: number, sodium: number) {
    feedback("pop", 8);
    setItems((prev) => {
      const found = prev.find((i) => i.name === name && i.source === "manual");
      if (found) return prev.map((i) => (i.key === found.key ? rescale(i, i.grams + 4.5) : i));
      const item = toDraft(
        {
          box: null,
          name,
          grams: 4.5,
          kcal: kcal * 0.045,
          protein_g: 0,
          carbs_g: 0,
          fat_g: fat * 0.045,
          fiber_g: 0,
          sugar_g: 0,
          sodium_mg: sodium * 0.045,
          confidence: 1,
        },
        "manual",
      );
      item.pieceGrams = 4.5;
      setExpandedItem(item.key);
      return [...prev, item];
    });
  }

  // Two quick taps on Log it could both start a save before the button re-renders
  // as disabled, logging the meal twice. The ref closes that gap.
  const savingRef = useRef(false);
  async function save() {
    if (savingRef.current) return;
    const valid = items.filter((i) => i.name.trim());
    if (valid.length === 0) return setError("Add at least one named item.");
    savingRef.current = true;
    setStatus("saving");
    setError("");
    try {
      const mealInput = {
        meal_type: mealType,
        eaten_at: eatenAt(day, mealType, editMeal),
        photo_path: editMeal?.photo_path,
        title: shownTitle || null,
        note: note || null,
        items: valid.map((i) => ({
          name: i.name.trim(),
          grams: round1(i.grams),
          kcal: round1(i.kcal),
          protein_g: round1(i.protein_g),
          carbs_g: round1(i.carbs_g),
          fat_g: round1(i.fat_g),
          fiber_g: round1(i.fiber_g),
          sugar_g: round1(i.sugar_g),
          sodium_mg: round1(i.sodium_mg),
          iron_mg: i.iron_mg ?? null,
          calcium_mg: i.calcium_mg ?? null,
          folate_ug: i.folate_ug ?? null,
          b12_ug: i.b12_ug ?? null,
          confidence: i.source === "manual" ? null : round1(i.confidence * 10) / 10,
          source: i.source,
        })),
      };
      if (editMeal) await saveMeal(editMeal.id, mealInput);
      else await saveMealWithPhoto(photo, { ...mealInput, client_id: clientId });
      onClose(true, Math.round(t.kcal));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
      setStatus("ready");
    } finally {
      savingRef.current = false;
    }
  }

  const t = totals(items);

  // What was already eaten that day (not counting this meal), so the meal can be scored
  // against what's left and the plan (cut, maintain or bulk).
  const { plan, chosen: planChosen } = usePlan();
  const [eatenBefore, setEatenBefore] = useState<{ kcal: number; protein_g: number } | null>(null);
  const editId = editMeal?.id;
  useEffect(() => {
    let live = true;
    const start = new Date(`${day}T00:00`);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    getDayTotals(start, end)
      .then(([totalsForDay]) => {
        if (!live) return;
        const own =
          editMeal && dayOf(new Date(editMeal.eaten_at)) === day ? totals(editMeal.meal_items) : null;
        setEatenBefore({
          kcal: Math.max(0, (totalsForDay?.kcal ?? 0) - (own?.kcal ?? 0)),
          protein_g: Math.max(0, (totalsForDay?.protein_g ?? 0) - (own?.protein_g ?? 0)),
        });
      })
      .catch(() => live && setEatenBefore(null));
    return () => {
      live = false;
    };
    // editMeal only matters by id; its items are the saved ones.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, editId]);
  const mealScore =
    eatenBefore && items.some((i) => i.kcal > 0)
      ? scoreMeal(items, { goals: ratingGoals, plan, before: eatenBefore })
      : null;
  // Tap the score to ask the coach about this meal before logging it.
  const [coachOpen, setCoachOpen] = useState(false);
  const coachQuestion = mealScore
    ? `I'm about to eat ${
        shownTitle ||
        items
          .map((i) => i.name)
          .filter(Boolean)
          .join(", ") ||
        "this meal"
      } (${Math.round(t.kcal)} kcal, ${Math.round(t.protein_g)} g protein). It scores ${mealScore.score}/10 for ${PLAN_FOR[plan]}. Should I eat all of it, or adjust the portion or swap something?`
    : undefined;
  const scoreRow = mealScore && (
    <button
      type="button"
      onClick={() => setCoachOpen(true)}
      aria-label={`Meal score ${mealScore.score} out of 10. Ask the coach about this meal`}
      className="mt-2 w-full border-t border-border pt-2 text-left text-xs text-muted"
    >
      {/* Two lines, so nothing is cut off on a phone: the score and what's left, then why. */}
      <span className="flex items-center gap-2">
        <RatingChip rating={mealScore} full />
        <span className="min-w-0 flex-1 tabular-nums">
          {mealScore.remainingAfter >= 0
            ? `${mealScore.remainingAfter.toLocaleString()} kcal left after this`
            : `${(-mealScore.remainingAfter).toLocaleString()} kcal over after this`}
        </span>
        <span className="shrink-0 font-semibold text-brand">Ask coach</span>
      </span>
      <span className="mt-1 block">
        {planChosen
          ? (mealScore.reasons[0] ?? `For ${PLAN_FOR[plan]}`)
          : "Scored for maintaining. Pick your plan in Me > Your plan."}
      </span>
    </button>
  );
  const coachLayer =
    coachOpen && typeof document !== "undefined"
      ? createPortal(
          <Coach open initialQuestion={coachQuestion} onClose={() => setCoachOpen(false)} />,
          document.body,
        )
      : null;

  const totalsRow = (
    <section className="flex items-center justify-between gap-2 text-center" aria-label="Meal totals">
      <div className="min-w-0">
        <Stat label="kcal" value={t.kcal} accent />
        {items.some((i) => i.source === "photo" && i.confidence < 0.5) && (
          <p className="text-xs text-muted">
            {Math.round(t.kcal * 0.75)}–{Math.round(t.kcal * 1.25)} range
          </p>
        )}
      </div>
      <Stat label="protein" value={t.protein_g} unit="g" />
      <Stat label="carbs" value={t.carbs_g} unit="g" />
      <Stat label="fat" value={t.fat_g} unit="g" />
    </section>
  );
  const totalsBlock = (
    <>
      {totalsRow}
      {scoreRow}
      {coachLayer}
    </>
  );

  const yesterday = shiftDay(today, -1);
  const otherDay = day !== today && day !== yesterday;
  const details = (
    <>
      <div className="flex items-center gap-2 overflow-x-auto" role="radiogroup" aria-label="Day">
        {[
          [today, "Today"],
          [yesterday, "Yesterday"],
        ].map(([value, label]) => (
          <button
            key={value}
            role="radio"
            aria-checked={day === value}
            onClick={() => setDay(value)}
            className={`chip ${day === value ? "chip-on" : ""}`}
          >
            {label}
          </button>
        ))}
        <label className={`chip relative inline-flex items-center gap-1.5 ${otherDay ? "chip-on" : ""}`}>
          <Icon name="calendar" size={16} />
          {otherDay
            ? new Date(`${day}T12:00`).toLocaleDateString(undefined, {
                weekday: "short",
                day: "numeric",
                month: "short",
              })
            : "Earlier"}
          <input
            type="date"
            value={day}
            max={today}
            onChange={(e) => e.target.value && e.target.value <= today && setDay(e.target.value)}
            aria-label="Pick a day"
            className="absolute inset-0 opacity-0"
          />
        </label>
      </div>

      <div className="flex gap-2 overflow-x-auto" role="radiogroup" aria-label="Meal type">
        {(["breakfast", "lunch", "dinner", "snack"] as MealType[]).map((m) => (
          <button
            key={m}
            role="radio"
            aria-checked={mealType === m}
            onClick={() => setMealType(m)}
            className={`chip ${mealType === m ? "chip-on" : ""}`}
          >
            {m}
          </button>
        ))}
      </div>

      <div
        className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        aria-label="Cooked with"
      >
        <span className="shrink-0 text-sm text-muted">Cooked with</span>
        {[
          ["Oil", 900, 100, 0],
          ["Ghee", 900, 100, 0],
          ["Coconut oil", 884, 100, 0],
          ["Butter", 717, 81, 11],
        ].map(([label, kcal, fat, sodium]) => (
          <button
            key={label}
            type="button"
            className="chip"
            onClick={() => addFat(String(label), Number(kcal), Number(fat), Number(sodium))}
          >
            {label}
          </button>
        ))}
      </div>

      {items.map((item) => (
        <ItemCard
          key={item.key}
          setRef={(el) => {
            cardRefs.current[item.key] = el;
          }}
          expanded={expandedItem === item.key}
          onExpand={() => setExpandedItem((key) => (key === item.key ? null : item.key))}
          item={item}
          goals={ratingGoals}
          highlighted={highlight === item.key}
          onChange={(fn) => update(item.key, fn)}
          onDelete={() => setItems((p) => p.filter((i) => i.key !== item.key))}
        />
      ))}

      <button onClick={addManual} className="btn-dashed">
        <span className="inline-flex items-center gap-1.5">
          <Icon name="plus" size={18} />
          Add item by hand
        </span>
      </button>

      <details className="card p-3">
        <summary className="cursor-pointer text-sm font-semibold">Add a note</summary>
        <div className="mt-3 flex flex-col gap-2">
          <label htmlFor="note" className="text-sm font-semibold">
            {photoUrl ? "Something the photo can’t show?" : "Anything else about this meal?"}
          </label>
          <textarea
            id="note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="cooked in 1 tbsp ghee, rice was 1 cup"
            className="field"
          />
          {photo && (
            <button onClick={() => analyze(note)} disabled={!note.trim()} className="btn-secondary">
              Re-analyze with note
            </button>
          )}
        </div>
      </details>
    </>
  );

  const footer = (
    <>
      <button
        onClick={save}
        disabled={status !== "ready" || items.length === 0}
        className="btn-primary mx-auto block w-full max-w-lg py-4 text-lg"
      >
        {status === "saving"
          ? "Saving…"
          : `${editMeal ? "Save changes" : "Log it"} · ${Math.round(t.kcal)} kcal`}
      </button>
    </>
  );

  const discard = () => {
    if (window.confirm("Discard this saved photo without logging it?")) onDiscard?.();
  };

  // Photo meals: full-screen photo with food pins, details in a bottom sheet.
  if (photoUrl) {
    // Wide screens (iPad landscape): photo on the left, details in a side panel.
    const side = view.w >= 900;
    const area = side
      ? { w: view.w - 452, h: view.h + 8 }
      : { w: view.w, h: Math.max(160, view.h - sheet.height + 8) };
    return (
      <div className="fixed inset-0 overflow-hidden bg-black">
        <PhotoStage
          photoUrl={photoUrl}
          natural={natural}
          onNatural={setNatural}
          area={{ w: area.w, h: area.h - 72 }}
          offsetTop={64}
          items={status === "analyzing" ? [] : items}
          active={expandedItem}
          onPin={focusItem}
        />
        <header
          className="fixed left-0 top-0 z-10 flex items-center gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]"
          style={{ width: side ? area.w : "100%" }}
        >
          <button
            onClick={() => onClose(false)}
            aria-label="Cancel"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-black/45 text-white backdrop-blur-md"
          >
            <Icon name="close" />
          </button>
          <input
            aria-label="Meal title"
            value={shownTitle}
            onChange={(e) => editTitle(e.target.value)}
            placeholder="Your meal"
            className="min-w-0 flex-1 truncate rounded-full bg-black/45 px-4 py-2.5 text-center font-semibold text-white outline-none backdrop-blur-md placeholder:text-white/60"
          />
          {onDiscard ? (
            <button
              onClick={discard}
              aria-label="Discard photo without logging"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-black/45 text-white backdrop-blur-md"
            >
              <Icon name="trash" />
            </button>
          ) : (
            <span className="w-11 shrink-0" />
          )}
        </header>
        {status !== "analyzing" && (
          <BottomSheet
            side={side}
            height={sheet.height}
            dragging={sheet.dragging}
            handlers={sheet.handlers}
            snap={sheet.snap}
            onToggle={() => sheet.setSnap(sheet.snap === "peek" ? "half" : "peek")}
            header={totalsBlock}
            footer={footer}
          >
            {details}
          </BottomSheet>
        )}
        {status === "analyzing" && (
          <AnalyzingScreen
            photoUrl={photoUrl}
            onCancel={() => onClose(false)}
            onSkip={onDiscard && discard}
          />
        )}
      </div>
    );
  }

  // Typed meals: plain page.
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 px-4 pb-32 pt-4">
      <header className="flex items-center justify-between">
        <button onClick={() => onClose(false)} className="btn-ghost" aria-label="Cancel">
          <Icon name="close" />
        </button>
        <input
          aria-label="Meal title"
          value={shownTitle}
          onChange={(e) => editTitle(e.target.value)}
          placeholder="Add food"
          className="min-w-0 flex-1 truncate bg-transparent px-2 text-center text-lg font-bold outline-none"
        />
        {onDiscard ? (
          <button onClick={discard} className="btn-ghost" aria-label="Discard photo without logging">
            <Icon name="trash" />
          </button>
        ) : (
          <span className="w-9" />
        )}
      </header>
      <QuickAdd onAdd={addQuick} added={items.map((i) => i.name)} autoFocus={items.length === 0} />
      {items.length > 0 && <div className="card px-4 py-3">{totalsBlock}</div>}
      {details}
      <div className="fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-background via-background to-transparent p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {footer}
      </div>
    </main>
  );
}

function Stat({
  label,
  value,
  unit = "",
  accent,
}: {
  label: string;
  value: number;
  unit?: string;
  accent?: boolean;
}) {
  return (
    <div>
      <div className={`text-xl font-black tabular-nums ${accent ? "text-brand" : ""}`}>
        {Math.round(value)}
        {unit}
      </div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  );
}

function foodIcon(name: string): IconName {
  const n = name.toLowerCase();
  if (/rice|biryani|pasta|noodle|oat|quinoa/.test(n)) return "food-grain";
  if (/chicken|meat|fish|egg|paneer|tofu|beef|pork/.test(n)) return "food-protein";
  if (/salad|vegetable|broccoli|carrot|spinach/.test(n)) return "food-veg";
  if (/bread|toast|sandwich|roti|naan|tortilla|wrap/.test(n)) return "food-bread";
  if (/fruit|apple|banana|orange|berr|mango/.test(n)) return "food-fruit";
  if (/cookie|cake|chocolate|chip|biscuit/.test(n)) return "food-snack";
  return "meal";
}

function ItemCard({
  item,
  onChange,
  onDelete,
  highlighted,
  setRef,
  expanded,
  onExpand,
  goals,
}: {
  item: DraftItem;
  goals: Goals;
  onChange: (fn: (i: DraftItem) => DraftItem) => void;
  onDelete: () => void;
  highlighted: boolean;
  setRef: (el: HTMLElement | null) => void;
  expanded: boolean;
  onExpand: () => void;
}) {
  const open = expanded;
  // Only rate a food that has numbers; a blank hand-added row has nothing to judge yet.
  const rating = item.kcal > 0 ? rateFood(item, goals) : null;
  const [numbersOpen, setNumbersOpen] = useState(false);
  const [unit, setUnit] = useState<keyof typeof UNITS | "g">("g");
  const low = item.source === "photo" && item.confidence < 0.5;
  // A fresh hand-added item has no food yet: show just the name search until
  // a food is picked or the user chooses to type the numbers in.
  const blank = item.source === "manual" && Object.values(item.perGram).every((v) => v === 0);
  const showPortion = !blank || numbersOpen;
  const badge =
    item.source === "manual" ? null : (
      <span className={`badge ${low ? "badge-low" : ""}`}>
        {low ? "rough" : `${Math.round(item.confidence * 100)}%`}
      </span>
    );
  // Range from the fixed reference portion, not the live grams: a max that
  // follows the value lets a drag push it up without limit.
  const sliderMax = Math.max(50, Math.ceil((item.baseGrams * 3) / 10) * 10);
  const id = item.key;
  const piecesToggle = (
    <button
      type="button"
      onClick={() =>
        onChange((i) =>
          i.pieceGrams
            ? { ...i, pieceGrams: null }
            : { ...i, pieceGrams: defaultPieceGrams(i.name) ?? Math.max(1, Math.round(i.grams)) },
        )
      }
      className="self-start text-sm text-brand underline-offset-2 hover:underline"
    >
      {item.pieceGrams ? "Use grams instead" : "Count in pieces"}
    </button>
  );

  return (
    <article
      ref={setRef}
      className={`card flex flex-col gap-3 p-3 transition-shadow ${highlighted ? "ring-2 ring-brand shadow-lg" : ""}`}
    >
      {!open && (
        <button onClick={onExpand} className="flex w-full items-center gap-2 text-left" aria-expanded={false}>
          <Icon name={foodIcon(item.name)} size={20} className="shrink-0 text-muted" />
          <span className="min-w-0 flex-1 truncate font-semibold">{item.name || "Food name"}</span>
          {rating && <RatingChip rating={rating} />}
          <span className="text-sm tabular-nums text-muted">
            {item.pieceGrams
              ? formatPieces(item.grams / item.pieceGrams, isFat(item.name) ? "tsp" : "piece")
              : `${Math.round(item.grams)} g`}
          </span>
          <span className="text-sm font-bold tabular-nums text-brand">{Math.round(item.kcal)} kcal</span>
          {badge}
          <Icon name="chevron-down" size={18} className="text-muted" />
        </button>
      )}
      {open && (
        <div className="flex items-center gap-2">
          <Icon name={foodIcon(item.name)} size={20} className="shrink-0 text-muted" />
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <FoodSearch
              value={item.name}
              onChange={(name) => onChange((i) => ({ ...i, name }))}
              onPick={(food) => onChange((i) => applyFood(i, food))}
              autoFocus={item.source === "manual" && !item.name}
              autoCheck
              skipAutoCheck={!!item.handNumbers}
            />
            {badge}
            <button
              onClick={onDelete}
              className="btn-ghost -mr-2 -mt-1"
              aria-label={`Remove ${item.name || "item"}`}
            >
              <Icon name="trash" size={20} />
            </button>
          </div>
          <button onClick={onExpand} aria-label="Collapse item" className="ml-auto text-muted">
            <Icon name="chevron-up" size={18} />
          </button>
        </div>
      )}

      {open && rating && (
        <p className="flex items-center gap-2 pl-7 text-sm text-muted">
          <RatingChip rating={rating} full />
          <span className="min-w-0 truncate">{rating.reasons.join(" · ")}</span>
        </p>
      )}

      {open && blank && !numbersOpen && (
        <p className="flex items-center justify-between gap-2 pl-7 text-sm text-muted">
          Pick a suggestion, or pause and AI checks it
          <button
            type="button"
            onClick={() => setNumbersOpen(true)}
            className="shrink-0 font-semibold text-brand underline-offset-2 hover:underline"
          >
            Enter numbers
          </button>
        </p>
      )}

      {open && showPortion && (
        <>
          {item.pieceGrams ? (
            <PieceStepper item={item} onChange={onChange} unitLabel={isFat(item.name) ? "tsp" : "piece"} />
          ) : (
            <>
              <div
                className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                aria-label="Portion unit"
              >
                {(["g", "katori", "ladle", "cup", "tbsp"] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={unit === u}
                    onClick={() => setUnit(u)}
                    className={`chip py-1 ${unit === u ? "chip-on" : ""}`}
                  >
                    {u === "g" ? "grams" : u}
                  </button>
                ))}
              </div>
              {unit !== "g" && (
                <PieceStepper item={item} onChange={onChange} unitLabel={unit} gramsPerUnit={UNITS[unit]} />
              )}
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  aria-label="Portion in grams"
                  aria-valuetext={`${Math.round(item.grams)} g, ${Math.round(item.kcal)} kcal`}
                  min={0}
                  max={sliderMax}
                  step={5}
                  value={Math.min(item.grams, sliderMax)}
                  onChange={(e) => onChange((i) => rescale(i, Number(e.target.value)))}
                  className="flex-1 accent-[var(--brand)]"
                />
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    inputMode="decimal"
                    aria-label="Exact grams"
                    min={0}
                    max={MAX_GRAMS}
                    value={item.grams}
                    onChange={(e) => onChange((i) => rescale(i, Number(e.target.value) || 0))}
                    className="field w-20 text-right tabular-nums"
                  />
                  <span className="text-sm text-muted">g</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex gap-2" aria-label="Quick portion amount">
                  {[0.5, 1, 2].map((factor) => (
                    <button
                      key={factor}
                      aria-pressed={item.grams === round1(item.baseGrams * factor)}
                      onClick={() => onChange((i) => rescale(i, i.baseGrams * factor))}
                      className={`chip py-1 ${item.grams === round1(item.baseGrams * factor) ? "chip-on" : ""}`}
                    >
                      {factor === 0.5 ? "½×" : `${factor}×`}
                    </button>
                  ))}
                </div>
                <span className="ml-auto">{piecesToggle}</span>
              </div>
            </>
          )}
          {item.pieceGrams ? piecesToggle : null}

          <div className="flex items-center justify-between text-sm">
            <span className="tabular-nums">
              <b className="text-brand">{Math.round(item.kcal)} kcal</b> · P {round1(item.protein_g)} · C{" "}
              {round1(item.carbs_g)} · F {round1(item.fat_g)}
            </span>
            <button
              onClick={() => setNumbersOpen((value) => !value)}
              aria-expanded={numbersOpen}
              aria-controls={`${id}-detail`}
              className="text-brand underline-offset-2 hover:underline"
            >
              {numbersOpen ? "Hide numbers" : "Edit numbers"}
            </button>
          </div>

          {numbersOpen && (
            <div id={`${id}-detail`} className="grid grid-cols-2 gap-2">
              {EXTRA_FIELDS.map((f) => (
                <label
                  key={f.key}
                  className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2 text-sm"
                >
                  <span>{f.label}</span>
                  <span className="flex items-center gap-1">
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      value={round1(item[f.key])}
                      onChange={(e) =>
                        onChange((i) => ({
                          ...setNutrient(i, f.key, Math.max(0, Number(e.target.value) || 0)),
                          source: "manual",
                          handNumbers: true,
                        }))
                      }
                      className="w-16 bg-transparent text-right tabular-nums outline-none"
                    />
                    <span className="text-muted">{f.unit}</span>
                  </span>
                </label>
              ))}
              {(["iron_mg", "calcium_mg", "folate_ug", "b12_ug"] as const).map((key) =>
                item[key] == null ? null : (
                  <div key={key} className="rounded-xl bg-surface-2 px-3 py-2 text-sm">
                    {key === "iron_mg"
                      ? "Iron"
                      : key === "calcium_mg"
                        ? "Calcium"
                        : key === "folate_ug"
                          ? "Folate"
                          : "Vitamin B12"}
                    : {round1(item[key]!)} {key.endsWith("_mg") ? "mg" : "µg"}
                  </div>
                ),
              )}
            </div>
          )}
        </>
      )}
    </article>
  );
}

// Cooking fats added from the "Cooked with" chips are counted in teaspoons.
const isFat = (name: string) => /^(oil|ghee|coconut oil|butter)$/i.test(name);
const plural = (n: number, unit: string) =>
  n === 1 || unit === "tsp" || unit === "tbsp" ? unit : `${unit}s`;
const formatPieces = (count: number, unit = "piece") => {
  const n = Math.round(count * 2) / 2;
  return `${n} ${plural(n, unit)}`;
};

// Portion as a piece count for countable foods (porotta, chapati, eggs...).
// Grams stay the saved value: grams = pieces x grams per piece.
function PieceStepper({
  item,
  onChange,
  unitLabel = "piece",
  gramsPerUnit,
}: {
  item: DraftItem;
  onChange: (fn: (i: DraftItem) => DraftItem) => void;
  unitLabel?: string;
  gramsPerUnit?: number;
}) {
  const per = gramsPerUnit ?? item.pieceGrams ?? 1;
  const count = Math.round((item.grams / per) * 2) / 2;
  const setCount = (n: number) => onChange((i) => rescale(i, Math.max(0, n) * per));
  const button =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-2 disabled:opacity-40";
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        aria-label={`One ${unitLabel} less`}
        disabled={count <= 0.5}
        onClick={() => setCount(count >= 1.5 ? count - 1 : 0.5)}
        className={button}
      >
        <Icon name="minus" size={18} />
      </button>
      <span className="min-w-20 text-center" aria-live="polite">
        <span className="block text-2xl font-light tabular-nums">{count}</span>
        <span className="block text-xs text-muted">{plural(count, unitLabel)}</span>
      </span>
      <button
        type="button"
        aria-label={`One ${unitLabel} more`}
        onClick={() => setCount(count < 1 ? 1 : count + 1)}
        className={button}
      >
        <Icon name="plus" size={18} />
      </button>
      <button type="button" onClick={() => setCount(count + 0.5)} className="chip py-1 text-sm">
        +½
      </button>
      {unitLabel === "piece" && (
        <label className="ml-auto flex items-center gap-1 text-sm text-muted">
          <input
            type="number"
            inputMode="numeric"
            aria-label="Grams per piece"
            min={1}
            max={1000}
            value={per}
            onChange={(e) => {
              const g = Math.min(1000, Math.max(1, Math.round(Number(e.target.value) || 1)));
              onChange((i) => rescale({ ...i, pieceGrams: g }, count * g));
            }}
            className="field w-16 px-2 text-right tabular-nums"
          />
          g each
        </label>
      )}
    </div>
  );
}

// Item names as one key, to tell when they change ("rice|sambar").
function namesKey(items: { name: string }[]) {
  return items
    .map((i) => i.name.trim().toLowerCase())
    .filter(Boolean)
    .join("|");
}

// A meal title from its item names: "Butter milk", "Rice and sambar",
// "Rice, sambar and 2 more".
export function titleFromNames(names: string[]) {
  const list = names.map((n) => n.trim()).filter(Boolean);
  if (!list.length) return "";
  const cap = (n: string) => n.charAt(0).toUpperCase() + n.slice(1);
  const rest = list.slice(1).map((n) => (/^[A-Z]{2,}/.test(n) ? n : n.charAt(0).toLowerCase() + n.slice(1)));
  if (list.length === 1) return cap(list[0]);
  const full =
    list.length === 2 ? `${cap(list[0])} and ${rest[0]}` : `${cap(list[0])}, ${rest[0]} and ${list.length - 2} more`;
  if (full.length <= TITLE_FIT) return full;
  // Too long for the header: keep "and N more" whole and shorten the first name.
  const more = ` and ${list.length - 1} more`;
  const first = cap(list[0]);
  const room = TITLE_FIT - more.length;
  return (first.length <= room ? first : `${first.slice(0, room - 1).trimEnd()}…`) + more;
}

// About what the title field shows on a phone in one line.
const TITLE_FIT = 28;

const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
