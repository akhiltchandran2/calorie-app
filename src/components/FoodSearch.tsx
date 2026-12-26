"use client";

import { apiHeaders } from "@/lib/api";
import { useEffect, useId, useRef, useState } from "react";
import { searchFoodHistory } from "@/lib/data";
import type { FoodSuggestion } from "@/lib/foods";
import Icon from "@/components/ui/Icon";
import { useSnackError } from "@/lib/snackbar";

const authHeader = () => apiHeaders(false);

// A ceiling on automatic checks per visit, so a long edit can't run up AI calls.
// Past it, the "Estimate with AI" row still works on a tap.
const AUTO_CHECK_LIMIT = 25;
let autoChecks = 0;

// Food name field with suggestions: your past foods, then USDA matches, then
// an "Estimate with AI" row for anything else. Picking one fills the nutrients.
// With onAi, the last row (and Return with nothing highlighted) hands the whole
// text to the caller instead, e.g. to read several foods out of one sentence.
export default function FoodSearch({
  value,
  onChange,
  onPick,
  autoFocus,
  onAi,
  aiLabel = (query) => `Estimate “${query}” with AI`,
  placeholder = "Food name",
  inputRef,
  className = "w-full bg-transparent text-base font-semibold outline-none placeholder:text-muted",
  autoCheck = false,
  skipAutoCheck = false,
}: {
  value: string;
  onChange: (name: string) => void;
  onPick: (food: FoodSuggestion) => void;
  autoFocus?: boolean;
  onAi?: (query: string) => Promise<void>;
  aiLabel?: (query: string) => string;
  placeholder?: string;
  inputRef?: React.Ref<HTMLInputElement>;
  className?: string;
  // Check the typed name by itself about a second after typing stops: one of your own
  // past foods with that exact name first (free), else an AI estimate. Used where a
  // name edits one item, not where a sentence adds several.
  autoCheck?: boolean;
  // Numbers typed by hand win: no automatic check then.
  skipAutoCheck?: boolean;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<FoodSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [estimating, setEstimating] = useState(false);
  const [error, setError] = useState("");
  useSnackError(error);
  const [active, setActive] = useState(-1);
  const typed = useRef(false); // only search after the user types, not on mount
  // The last name checked, so a pause on the same name (or a case change) doesn't ask again.
  const lastChecked = useRef(value.trim().toLowerCase());
  // Each check gets a number; an answer that comes back after newer typing is dropped.
  const checkSeq = useRef(0);
  const [autoState, setAutoState] = useState<"idle" | "checking" | "failed">("idle");

  const query = value.trim();
  // With the automatic check the AI row goes: the list only offers saved and known foods.
  const showAi = query.length >= 2 && !autoCheck;
  const rowCount = results.length + (showAi ? 1 : 0);

  useEffect(() => {
    if (!typed.current || query.length < 2) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      const [history, usda] = await Promise.all([
        searchFoodHistory(query).catch(() => [] as FoodSuggestion[]),
        authHeader()
          .then((headers) =>
            fetch(`/api/foods?q=${encodeURIComponent(query)}`, { headers, signal: controller.signal }),
          )
          .then((r) => (r.ok ? r.json() : { foods: [] }))
          .then((d: { foods: FoodSuggestion[] }) => d.foods)
          .catch(() => [] as FoodSuggestion[]),
      ]);
      if (controller.signal.aborted) return;
      setResults([...history, ...usda]);
      setActive(-1);
      setLoading(false);
    }, 250);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);

  function pick(food: FoodSuggestion) {
    checkSeq.current++; // a pick wins over any check still on its way
    lastChecked.current = food.name.trim().toLowerCase();
    setAutoState("idle");
    onPick(food);
    setOpen(false);
    setResults([]);
    typed.current = false;
  }

  async function estimate(auto = false) {
    const seq = ++checkSeq.current;
    const asked = query;
    lastChecked.current = asked.toLowerCase();
    setEstimating(true);
    if (auto) setAutoState("checking");
    setError("");
    if (onAi) {
      setOpen(false);
      typed.current = false;
      await onAi(query).finally(() => setEstimating(false));
      return;
    }
    try {
      const res = await fetch("/api/estimate", {
        method: "POST",
        headers: { "content-type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({ name: query }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Couldn't estimate that food");
      if (seq !== checkSeq.current) return; // newer typing since: this answer is stale
      if (auto) {
        // Fill the numbers without closing a list the user may still be reading.
        onPick(json.food as FoodSuggestion);
        setAutoState("idle");
      } else pick(json.food as FoodSuggestion);
    } catch (e) {
      if (seq !== checkSeq.current) return;
      if (auto) {
        setAutoState("failed");
        lastChecked.current = ""; // let a retry, or the next pause, ask again
      } else setError(e instanceof Error ? e.message : "Couldn't estimate that food");
    } finally {
      setEstimating(false);
    }
  }

  // The automatic check, a second after typing stops on a name of 3 or more letters.
  useEffect(() => {
    if (!autoCheck || !typed.current) return;
    checkSeq.current++; // typing again: any check still out is now stale
    const name = query.toLowerCase();
    if (skipAutoCheck || name.length < 3 || name === lastChecked.current) return;
    const timer = window.setTimeout(() => {
      if (name === lastChecked.current) return; // a pick in the meantime wins
      // One of your own foods with exactly this name: use it, no AI call needed.
      const own = results.find((r) => r.source === "history" && r.name.trim().toLowerCase() === name);
      if (own) {
        lastChecked.current = name;
        onPick(own);
        return;
      }
      if (autoChecks >= AUTO_CHECK_LIMIT) return;
      autoChecks++;
      void estimate(true);
    }, 1100);
    return () => window.clearTimeout(timer);
    // results is read at fire time on purpose; estimate and onPick are stable enough here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, autoCheck, skipAutoCheck]);

  function choose(index: number) {
    if (index < results.length) pick(results[index]);
    else if (showAi) void estimate();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    // Return with nothing highlighted checks the name now instead of waiting.
    if (e.key === "Enter" && autoCheck && active < 0 && query.length >= 2 && !estimating) {
      e.preventDefault();
      setOpen(false);
      void estimate(true);
      return;
    }
    if (e.key === "Enter" && onAi && active < 0 && showAi && !estimating) {
      e.preventDefault();
      void estimate();
      return;
    }
    if (!open || rowCount === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a + 1) % rowCount);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a <= 0 ? rowCount - 1 : a - 1));
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      choose(active);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const expanded = open && (autoCheck ? results.length > 0 : showAi);
  return (
    <div className="relative min-w-0 flex-1">
      <input
        role="combobox"
        aria-label="Food name"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
        ref={inputRef}
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        autoComplete="off"
        enterKeyHint={onAi ? "go" : undefined}
        onChange={(e) => {
          typed.current = true;
          setOpen(true);
          setError("");
          if (autoState !== "idle") setAutoState("idle");
          onChange(e.target.value);
        }}
        onFocus={() => typed.current && setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        className={className}
      />
      {autoCheck && autoState !== "idle" && (
        // A small mark over the end of the field, so the row never moves and the name stays readable.
        <span className="absolute inset-y-0 right-0 flex items-center bg-surface pl-1" aria-live="polite">
          {autoState === "checking" ? (
            <span role="status" aria-label="Checking with AI" className="grid size-8 place-items-center text-muted">
              <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
            </span>
          ) : (
            <button
              type="button"
              aria-label="Check failed. Check again"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void estimate(true)}
              className="grid size-8 place-items-center rounded-full text-danger"
            >
              <Icon name="refresh" size={18} />
            </button>
          )}
        </span>
      )}
      {expanded && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Food suggestions"
          // Keep focus in the input so tapping a row doesn't blur and close the list first.
          onMouseDown={(e) => e.preventDefault()}
          className={`absolute left-0 top-full z-30 mt-2 max-h-72 overflow-y-auto rounded-2xl bg-surface p-1 shadow-xl ring-1 ring-black/5 dark:ring-white/10 ${
            // In an item card: from the name to the card's inner edge, never past it.
            autoCheck ? "-right-16" : "w-[min(22rem,calc(100vw-4rem))]"
          }`}
        >
          {results.map((food, i) => (
            <li
              key={`${food.source}-${food.name}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={active === i}
              onClick={() => pick(food)}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ${active === i ? "bg-surface-2" : ""}`}
            >
              <Icon
                name={food.source === "history" ? "refresh" : "meal"}
                size={18}
                className="shrink-0 text-muted"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{food.name}</span>
                <span className="block text-xs text-muted">{food.detail}</span>
              </span>
              <span className="shrink-0 text-xs font-semibold tabular-nums text-muted">
                {Math.round(food.per100.kcal)} kcal
              </span>
            </li>
          ))}
          {loading && results.length === 0 && (
            <li className="px-3 py-2 text-xs text-muted" aria-live="polite">
              Searching…
            </li>
          )}
          {showAi && (
            <li
              id={`${listId}-${results.length}`}
              role="option"
              aria-selected={active === results.length}
              aria-disabled={estimating}
              onClick={() => !estimating && void estimate()}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-brand ${active === results.length ? "bg-surface-2" : ""}`}
            >
              <Icon name="target" size={18} className="shrink-0" />
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                {estimating ? "Estimating…" : aiLabel(query)}
              </span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
