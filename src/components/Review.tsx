"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { blobToBase64 } from "@/lib/image";
import type { MealType } from "@/components/ui/types";
import Icon, { type IconName } from "@/components/ui/Icon";
import FoodSearch from "@/components/FoodSearch";
import { applyFood } from "@/lib/foods";
import {
  type Analysis,
  type DraftItem,
  type NutrientKey,
  rescale,
  MAX_GRAMS,
  defaultPieceGrams,
  round1,
  setNutrient,
  toDraft,
  totals,
} from "@/lib/nutrition";

function guessMealType(d = new Date()): MealType {
  const h = d.getHours();
  if (h < 11) return "breakfast";
  if (h < 16) return "lunch";
  if (h >= 18 && h < 23) return "dinner";
  return "snack";
}

const LOADING_LINES = [
  "Sniffing the pixels…",
  "Counting every grain…",
  "Weighing it with my eyes…",
  "Consulting the snack oracle…",
];

const EXTRA_FIELDS: { key: NutrientKey; label: string; unit: string }[] = [
  { key: "kcal", label: "Calories", unit: "kcal" },
  { key: "protein_g", label: "Protein", unit: "g" },
  { key: "carbs_g", label: "Carbs", unit: "g" },
  { key: "fat_g", label: "Fat", unit: "g" },
  { key: "fiber_g", label: "Fiber", unit: "g" },
  { key: "sugar_g", label: "Sugar", unit: "g" },
  { key: "sodium_mg", label: "Sodium", unit: "mg" },
];

export default function Review({
  photo,
  mealType: initialMealType,
  onClose,
}: {
  photo: Blob | null;
  mealType?: MealType;
  onClose: (saved: boolean, kcal?: number) => void;
}) {
  const [items, setItems] = useState<DraftItem[]>([]);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [mealType, setMealType] = useState<MealType>(initialMealType ?? guessMealType());
  const [status, setStatus] = useState<"analyzing" | "ready" | "saving">(photo ? "analyzing" : "ready");
  const [error, setError] = useState("");
  const [analysisFailed, setAnalysisFailed] = useState(false);
  const [line, setLine] = useState(0);
  const photoUrl = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  const started = useRef(false);
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});
  const [highlight, setHighlight] = useState("");
  const [expandedItem, setExpandedItem] = useState<string | null>(null);
  const [photoShrunk, setPhotoShrunk] = useState(false);

  useEffect(
    () => () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
    },
    [photoUrl],
  );

  useEffect(() => {
    if (status !== "analyzing") return;
    const t = setInterval(() => setLine((l) => (l + 1) % LOADING_LINES.length), 1600);
    return () => clearInterval(t);
  }, [status]);

  useEffect(() => {
    const onScroll = () => setPhotoShrunk(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  async function analyze(withNote: string) {
    if (!photo) return;
    setStatus("analyzing");
    setError("");
    setAnalysisFailed(false);
    try {
      const { data } = await supabase.auth.getSession();
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${data.session?.access_token ?? ""}`,
        },
        body: JSON.stringify({ image: await blobToBase64(photo), note: withNote }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Analysis failed");
      const analysis = json as Analysis;
      if (!analysis.is_food) setError("No food spotted. Add items by hand or retake.");
      setTitle(analysis.meal_title);
      // Keep manual items; replace only the previous photo guesses.
      setItems((prev) => [
        ...prev.filter((i) => i.source === "manual"),
        ...analysis.items.map((i) => toDraft(i, "photo")),
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Analysis failed");
      setAnalysisFailed(true);
    } finally {
      setStatus("ready");
    }
  }

  useEffect(() => {
    if (photo && !started.current) {
      started.current = true;
      void analyze("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo]);

  function update(key: string, fn: (i: DraftItem) => DraftItem) {
    setItems((prev) => prev.map((i) => (i.key === key ? fn(i) : i)));
  }

  function addManual() {
    const item = toDraft(
      {
        box: null,
        name: "",
        grams: 100,
        kcal: 0,
        protein_g: 0,
        carbs_g: 0,
        fat_g: 0,
        fiber_g: 0,
        sugar_g: 0,
        sodium_mg: 0,
        confidence: 1,
      },
      "manual",
    );
    setItems((prev) => [...prev, item]);
    setExpandedItem(item.key);
  }

  async function save() {
    const valid = items.filter((i) => i.name.trim());
    if (valid.length === 0) return setError("Add at least one named item.");
    setStatus("saving");
    setError("");
    try {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) throw new Error("Session expired. Sign in again.");

      let photo_path: string | null = null;
      if (photo) {
        photo_path = `${uid}/${crypto.randomUUID()}.jpg`;
        const up = await supabase.storage
          .from("meal-photos")
          .upload(photo_path, photo, { contentType: "image/jpeg" });
        if (up.error) throw up.error;
      }

      const { data: meal, error: mealErr } = await supabase
        .from("meals")
        .insert({ meal_type: mealType, photo_path, note: title || null })
        .select("id")
        .single();
      if (mealErr) throw mealErr;

      const { error: itemsErr } = await supabase.from("meal_items").insert(
        valid.map((i) => ({
          meal_id: meal.id,
          name: i.name.trim(),
          grams: round1(i.grams),
          kcal: round1(i.kcal),
          protein_g: round1(i.protein_g),
          carbs_g: round1(i.carbs_g),
          fat_g: round1(i.fat_g),
          fiber_g: round1(i.fiber_g),
          sugar_g: round1(i.sugar_g),
          sodium_mg: round1(i.sodium_mg),
          confidence: i.source === "manual" ? null : round1(i.confidence * 10) / 10,
          source: i.source,
        })),
      );
      if (itemsErr) {
        await supabase.from("meals").delete().eq("id", meal.id); // no half-saved meals
        throw itemsErr;
      }
      onClose(true, Math.round(t.kcal));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
      setStatus("ready");
    }
  }

  const t = totals(items);

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 px-4 pb-32 pt-4">
      <header className="flex items-center justify-between">
        <button onClick={() => onClose(false)} className="btn-ghost" aria-label="Cancel">
          <Icon name="close" />
        </button>
        <input
          aria-label="Meal title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={photo ? "Your meal" : "Add food"}
          className="w-56 bg-transparent text-center text-lg font-bold outline-none"
        />
        <span className="w-9" />
      </header>

      {photoUrl && (
        <div
          className={`sticky top-0 z-10 relative overflow-hidden rounded-3xl ${photoShrunk ? "h-[120px]" : "h-[260px]"} transition-[height] duration-300 motion-reduce:transition-none`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photoUrl} alt="Meal photo" className="h-full w-full object-cover" />
          {status === "ready" &&
            (() => {
              const tagged = items.filter((i) => i.box);
              const placed: number[] = [];
              const points = tagged.map((item) => {
                const [ymin, xmin, ymax, xmax] = item.box!;
                const x = Math.min(96, Math.max(4, (xmin + xmax) / 20));
                let y = Math.min(90, Math.max(10, (ymin + ymax) / 20));
                while (placed.some((prior) => Math.abs(prior - y) < 17)) y = y > 50 ? y - 17 : y + 17;
                y = Math.min(90, Math.max(10, y));
                placed.push(y);
                return { x, y, dotY: (ymin + ymax) / 20, dotX: (xmin + xmax) / 20 };
              });
              return (
                <>
                  <svg
                    className="pointer-events-none absolute inset-0 z-[5] h-full w-full"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    aria-hidden
                  >
                    {points.map((p, i) => {
                      const right = p.dotX < 52;
                      return (
                        <g key={tagged[i].key}>
                          <line
                            x1={p.dotX}
                            y1={p.dotY}
                            x2={Math.max(4, Math.min(96, p.x + (right ? 12 : -12)))}
                            y2={p.y}
                            stroke="white"
                            strokeWidth="0.45"
                            vectorEffect="non-scaling-stroke"
                          />
                          <circle cx={p.dotX} cy={p.dotY} r="0.9" fill="white" />
                        </g>
                      );
                    })}
                  </svg>
                  {tagged.map((item, index) => {
                    const p = points[index];
                    const right = p.dotX < 52;
                    return (
                      <button
                        key={item.key}
                        onClick={() => {
                          setHighlight(item.key);
                          setExpandedItem(item.key);
                          cardRefs.current[item.key]?.scrollIntoView({ behavior: "smooth", block: "center" });
                          window.setTimeout(() => setHighlight(""), 1300);
                        }}
                        aria-label={`Jump to ${item.name}`}
                        className="absolute z-10 flex max-w-[44%] -translate-y-1/2 flex-col rounded-xl bg-white px-2.5 py-1.5 text-left text-stone-900 shadow-lg"
                        style={{
                          left: `${right ? Math.min(96, p.x + 3) : Math.max(4, p.x - 3)}%`,
                          top: `${p.y}%`,
                          transform: `translate(${right ? "0" : "-100%"}, -50%)`,
                          animationDelay: `${index * 100}ms`,
                        }}
                      >
                        <span className="truncate text-[10px] font-medium">{item.name}</span>
                        <span className="text-xs font-extrabold">{Math.round(item.kcal)} kcal</span>
                      </button>
                    );
                  })}
                </>
              );
            })()}
          {status === "analyzing" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/45 text-white">
              <div className="scan-line" aria-hidden />
              <p className="text-lg font-semibold" aria-live="polite">
                {LOADING_LINES[line]}
              </p>
            </div>
          )}
        </div>
      )}

      {status === "analyzing" && (
        <div className="space-y-3" aria-label="Analyzing meal">
          {[0, 1, 2].map((n) => (
            <div key={n} className="card flex h-20 animate-pulse items-center gap-3 p-4">
              <div className="h-10 w-10 rounded-xl bg-surface-2" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-2/3 rounded bg-surface-2" />
                <div className="h-3 w-1/3 rounded bg-surface-2" />
              </div>
            </div>
          ))}
        </div>
      )}

      {status !== "analyzing" && (
        <>
          <section
            className="card flex items-center justify-between gap-2 px-4 py-3 text-center"
            aria-label="Meal totals"
          >
            <div className="min-w-0">
              <Stat label="kcal" value={t.kcal} accent />
              {items.some((i) => i.source === "photo" && i.confidence < 0.5) && (
                <p className="text-[10px] text-muted">
                  {Math.round(t.kcal * 0.75)}–{Math.round(t.kcal * 1.25)} range
                </p>
              )}
            </div>
            <Stat label="protein" value={t.protein_g} unit="g" />
            <Stat label="carbs" value={t.carbs_g} unit="g" />
            <Stat label="fat" value={t.fat_g} unit="g" />
          </section>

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

          {items.map((item) => (
            <ItemCard
              key={item.key}
              setRef={(el) => {
                cardRefs.current[item.key] = el;
              }}
              expanded={expandedItem === item.key}
              onExpand={() => setExpandedItem((key) => (key === item.key ? null : item.key))}
              item={item}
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

          {photo && (
            <details className="card p-3">
              <summary className="cursor-pointer text-sm font-semibold">Add a note</summary>
              <div className="mt-3 flex flex-col gap-2">
                <label htmlFor="note" className="text-sm font-semibold">
                  Something the photo can&apos;t show?
                </label>
                <textarea
                  id="note"
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="cooked in 1 tbsp ghee, rice was 1 cup"
                  className="field"
                />
                <button onClick={() => analyze(note)} disabled={!note.trim()} className="btn-secondary">
                  Re-analyze with note
                </button>
              </div>
            </details>
          )}
        </>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-background via-background to-transparent p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {/* Errors sit in the fixed bar so they are visible without scrolling. */}
        {error && (
          <div role="alert" className="card mx-auto mb-3 flex max-w-lg items-center gap-3 p-3 text-sm">
            <p className="flex-1 text-danger">{error}</p>
            {analysisFailed && (
              <button onClick={() => analyze(note)} className="btn-secondary shrink-0 py-1.5 text-sm">
                Retry
              </button>
            )}
            {(analysisFailed || error.includes("No food")) && (
              <button onClick={addManual} className="btn-secondary shrink-0 py-1.5 text-sm">
                Add by hand
              </button>
            )}
          </div>
        )}
        <button
          onClick={save}
          disabled={status !== "ready" || items.length === 0}
          className="btn-primary mx-auto block w-full max-w-lg py-4 text-lg"
        >
          {status === "saving" ? "Saving…" : `Log it · ${Math.round(t.kcal)} kcal`}
        </button>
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
}: {
  item: DraftItem;
  onChange: (fn: (i: DraftItem) => DraftItem) => void;
  onDelete: () => void;
  highlighted: boolean;
  setRef: (el: HTMLElement | null) => void;
  expanded: boolean;
  onExpand: () => void;
}) {
  const open = expanded;
  const [numbersOpen, setNumbersOpen] = useState(false);
  const low = item.source === "photo" && item.confidence < 0.5;
  // Range from the fixed reference portion, not the live grams: a max that
  // follows the value lets a drag push it up without limit.
  const sliderMax = Math.max(50, Math.ceil((item.baseGrams * 3) / 10) * 10);
  const id = item.key;

  return (
    <article
      ref={setRef}
      className={`card flex flex-col gap-3 p-3 transition-shadow ${highlighted ? "ring-2 ring-brand shadow-lg" : ""}`}
    >
      {!open && (
        <button onClick={onExpand} className="flex w-full items-center gap-2 text-left" aria-expanded={false}>
          <Icon name={foodIcon(item.name)} size={20} className="shrink-0 text-muted" />
          <span className="min-w-0 flex-1 truncate font-semibold">{item.name || "Food name"}</span>
          <span className="text-sm tabular-nums text-muted">
            {item.pieceGrams ? formatPieces(item.grams / item.pieceGrams) : `${Math.round(item.grams)} g`}
          </span>
          <span className="text-sm font-bold tabular-nums text-brand">{Math.round(item.kcal)} kcal</span>
          <span className={`badge ${item.source === "manual" ? "badge-exact" : low ? "badge-low" : ""}`}>
            {item.source === "manual" ? "exact" : low ? "rough" : `${Math.round(item.confidence * 100)}%`}
          </span>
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
            />
            <span className={`badge ${item.source === "manual" ? "badge-exact" : low ? "badge-low" : ""}`}>
              {item.source === "manual"
                ? "exact"
                : low
                  ? "rough guess"
                  : `${Math.round(item.confidence * 100)}% sure`}
            </span>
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

      {open && (
        <>
          {item.pieceGrams ? (
            <PieceStepper item={item} onChange={onChange} />
          ) : (
            <>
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
              <div className="flex gap-2" aria-label="Quick portion amount">
                {[0.5, 1, 2].map((factor) => (
                  <button
                    key={factor}
                    aria-pressed={item.grams === round1(item.baseGrams * factor)}
                    onClick={() => onChange((i) => rescale(i, i.baseGrams * factor))}
                    className={`chip py-1 ${item.grams === round1(item.baseGrams * factor) ? "chip-on" : ""}`}
                  >
                    {factor === 0.5 ? "½x" : `${factor}x`}
                  </button>
                ))}
              </div>
            </>
          )}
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
                        }))
                      }
                      className="w-16 bg-transparent text-right tabular-nums outline-none"
                    />
                    <span className="text-muted">{f.unit}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
        </>
      )}
    </article>
  );
}

const formatPieces = (count: number) => {
  const n = Math.round(count * 2) / 2;
  return `${n} ${n === 1 ? "piece" : "pieces"}`;
};

// Portion as a piece count for countable foods (porotta, chapati, eggs...).
// Grams stay the saved value: grams = pieces x grams per piece.
function PieceStepper({
  item,
  onChange,
}: {
  item: DraftItem;
  onChange: (fn: (i: DraftItem) => DraftItem) => void;
}) {
  const per = item.pieceGrams ?? 1;
  const count = Math.round((item.grams / per) * 2) / 2;
  const setCount = (n: number) => onChange((i) => rescale(i, Math.max(0.5, n) * (i.pieceGrams ?? 1)));
  const button =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-2 disabled:opacity-40";
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        aria-label="One piece less"
        disabled={count <= 0.5}
        onClick={() => setCount(count >= 1.5 ? count - 1 : 0.5)}
        className={button}
      >
        <Icon name="minus" size={18} />
      </button>
      <span className="min-w-20 text-center" aria-live="polite">
        <span className="block text-2xl font-light tabular-nums">{count}</span>
        <span className="block text-xs text-muted">{count === 1 ? "piece" : "pieces"}</span>
      </span>
      <button
        type="button"
        aria-label="One piece more"
        onClick={() => setCount(count < 1 ? 1 : count + 1)}
        className={button}
      >
        <Icon name="plus" size={18} />
      </button>
      <button type="button" onClick={() => setCount(count + 0.5)} className="chip py-1 text-sm">
        +½
      </button>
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
    </div>
  );
}
