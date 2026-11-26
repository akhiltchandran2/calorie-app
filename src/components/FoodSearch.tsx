"use client";

import { apiHeaders } from "@/lib/api";
import { useEffect, useId, useRef, useState } from "react";
import { searchFoodHistory } from "@/lib/data";
import type { FoodSuggestion } from "@/lib/foods";
import Icon from "@/components/ui/Icon";
import { useSnackError } from "@/lib/snackbar";

const authHeader = () => apiHeaders(false);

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

  const query = value.trim();
  const showAi = query.length >= 2;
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
    onPick(food);
    setOpen(false);
    setResults([]);
    typed.current = false;
  }

  async function estimate() {
    setEstimating(true);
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
      pick(json.food as FoodSuggestion);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't estimate that food");
    } finally {
      setEstimating(false);
    }
  }

  function choose(index: number) {
    if (index < results.length) pick(results[index]);
    else if (showAi) void estimate();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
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

  const expanded = open && showAi;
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
          onChange(e.target.value);
        }}
        onFocus={() => typed.current && setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        className={className}
      />
      {expanded && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Food suggestions"
          // Keep focus in the input so tapping a row doesn't blur and close the list first.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 top-full z-30 mt-2 w-[min(22rem,calc(100vw-4rem))] max-h-72 overflow-y-auto rounded-2xl bg-surface p-1 shadow-xl ring-1 ring-black/5 dark:ring-white/10"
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
        </ul>
      )}
    </div>
  );
}
