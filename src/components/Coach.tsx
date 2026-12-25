"use client";

import { useEffect, useRef, useState } from "react";
import Sheet from "@/components/ui/Sheet";
import RatingChip from "@/components/ui/RatingChip";
import { apiHeaders } from "@/lib/api";
import { buildCoachContext, type CoachContext } from "@/lib/coach";
import { snackError } from "@/lib/snackbar";
import { PLAN_FOR, type Plan } from "@/lib/score";

// A food the coach recommended, ready to log.
export type CoachFood = {
  name: string;
  grams: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
};
export type Message = {
  role: "user" | "assistant";
  content: string;
  suggestions?: string[];
  foods?: CoachFood[];
};
// Starter questions follow the time of day, so the first one is usually what you'd ask now.
const starters = (plan: Plan, hour: number) => {
  const next =
    plan === "maintain"
      ? "What should I eat with what's left?"
      : `What should I eat next for ${PLAN_FOR[plan]}?`;
  const moment =
    hour < 11
      ? "Plan my meals for today"
      : hour >= 20
        ? "A light dinner idea for tonight"
        : "High-protein Kerala snack ideas";
  return hour < 11
    ? [moment, "How was my week?", "How's my caffeine today?", next]
    : [next, moment, "Rate what I've eaten today", "How's my caffeine today?", "How was my week?"];
};

// The conversation stays while the app is open, so closing the sheet to check a meal
// and coming back doesn't lose it. It starts fresh on a new day.
let kept: { day: string; messages: Message[] } | null = null;
const todayKey = () => new Date().toDateString();
// For the demo preview page only: start the coach with a made-up conversation.
export function seedCoachConversation(messages: Message[]) {
  kept = { day: todayKey(), messages };
}

export default function Coach({
  open,
  onClose,
  initialQuestion,
  onLogFood,
}: {
  open: boolean;
  onClose: () => void;
  initialQuestion?: string;
  // Opens a recommended food in Review to log it. Not offered while already reviewing.
  onLogFood?: (food: CoachFood) => void;
}) {
  if (!open) return null;
  return <CoachSession onClose={onClose} initialQuestion={initialQuestion} onLogFood={onLogFood} />;
}

function CoachSession({
  onClose,
  initialQuestion,
  onLogFood,
}: {
  onClose: () => void;
  initialQuestion?: string;
  onLogFood?: (food: CoachFood) => void;
}) {
  const [context, setContext] = useState<CoachContext | null>(null);
  const [messages, setMessages] = useState<Message[]>(() => (kept?.day === todayKey() ? kept.messages : []));
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [contextLoading, setContextLoading] = useState(true);
  const messagesEnd = useRef<HTMLDivElement>(null);
  const retry = useRef<(() => void) | null>(null);
  const asked = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    kept = { day: todayKey(), messages };
  }, [messages]);

  useEffect(() => {
    let live = true;
    buildCoachContext(new Date())
      .then((value) => live && setContext(value))
      .catch(() => live && snackError("Couldn't load your food log. Close and reopen Coach to retry."))
      .finally(() => live && setContextLoading(false));
    return () => {
      live = false;
    };
  }, []);

  // Braces matter: scrollIntoView returns a Promise in newer browsers, and an
  // effect may only return a cleanup function.
  useEffect(() => {
    messagesEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  const send = async (value = question) => {
    const text = value.trim();
    if (!text || !context || loading) return;
    const history = messages;
    setMessages([...history, { role: "user", content: text }]);
    setQuestion("");
    if (inputRef.current) inputRef.current.style.height = ""; // back to one line
    setLoading(true);
    const attempt = async () => {
      try {
        const response = await fetch("/api/coach", {
          method: "POST",
          headers: await apiHeaders(),
          body: JSON.stringify({
            question: text,
            context,
            history: history.slice(-12).map(({ role, content }) => ({ role, content: content.slice(-500) })),
          }),
          // A reply lost while the app was in the background would otherwise spin forever.
          signal: AbortSignal.timeout(45_000),
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || "Couldn't get a coach reply.");
        setMessages((current) => [
          ...current,
          { role: "assistant", content: body.answer, suggestions: body.suggestions, foods: body.foods },
        ]);
        retry.current = null;
      } catch (error) {
        const timedOut = error instanceof DOMException && error.name === "TimeoutError";
        const message = timedOut
          ? "The coach took too long to answer."
          : error instanceof Error
            ? error.message
            : "Couldn't get a coach reply.";
        retry.current = () => {
          setLoading(true);
          void attempt();
        };
        snackError(message, { label: "Retry", onClick: () => retry.current?.() });
      } finally {
        setLoading(false);
      }
    };
    await attempt();
  };

  // A question handed over from a food or meal: send it once the log has loaded.
  useEffect(() => {
    if (!initialQuestion || !context || asked.current) return;
    asked.current = true;
    void send(initialQuestion);
    // send reads the latest state when it runs; it only needs to fire once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuestion, context]);

  const today = context?.today;
  const foods = context?.todayFoods ?? [];

  return (
    <Sheet open onClose={onClose} title="Coach">
      <div className="flex min-h-[60dvh] flex-col">
        {/* The coach is the subject: a calm orb that breathes only while it thinks,
            with where the day stands under it. */}
        <div className="flex flex-col items-center gap-2 pb-4 pt-1">
          <span
            aria-hidden
            className={`coach-orb ${messages.length ? "coach-orb-small" : ""} ${loading || contextLoading ? "coach-orb-thinking" : ""}`}
          />
          <p className="text-center text-sm text-muted" role="status">
            {today
              ? `${Math.round(today.consumed.kcal).toLocaleString()} of ${today.goals.kcal.toLocaleString()} kcal · ${Math.max(0, Math.round(today.remaining.protein_g))} g protein to go${context?.caffeine.today_mg ? ` · ${context.caffeine.today_mg} mg caffeine` : ""}`
              : contextLoading
                ? "Reading today's log…"
                : "Couldn't read today's log"}
          </p>
          {messages.length > 0 && (
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                kept = null;
                setMessages([]);
              }}
              className="min-h-9 rounded-full px-3 text-xs font-semibold text-brand disabled:opacity-50"
            >
              New chat
            </button>
          )}
        </div>

        {foods.length > 0 && (
          <div className="mb-3" aria-label="Ask about a food from today">
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {foods.map((food, index) => (
                <button
                  key={`${food.name}-${index}`}
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    void send(`How does the ${food.name} (${Math.round(food.grams)} g) affect my plan today?`)
                  }
                  className="flex min-h-10 shrink-0 items-center gap-2 rounded-full bg-surface-2 py-1.5 pl-3 pr-2 text-sm font-semibold"
                >
                  <span className="max-w-[9rem] truncate">{food.name}</span>
                  <RatingChip rating={food.rating} />
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex-1 space-y-3 pb-4" aria-live="polite">
          {!messages.length && (
            <div className="grid grid-cols-1 gap-2" aria-label="Starter questions">
              {starters(context?.today.plan ?? "maintain", new Date().getHours()).map((starter) => (
                <button
                  key={starter}
                  type="button"
                  className="btn-secondary min-h-11 w-full text-left text-sm"
                  disabled={!context || loading}
                  onClick={() => void send(starter)}
                >
                  {starter}
                </button>
              ))}
            </div>
          )}
          {messages.map((message, index) => (
            <div key={`${index}-${message.role}`}>
              <div
                className={`max-w-[90%] whitespace-pre-line rounded-2xl px-4 py-3 text-sm leading-relaxed ${message.role === "user" ? "ml-auto bg-[var(--brand)] text-[var(--brand-ink)]" : "bg-surface-2"}`}
              >
                {message.content}
              </div>
              {onLogFood && message.role === "assistant" && message.foods?.length ? (
                <div className="mt-2 max-w-[90%] space-y-1.5" aria-label="Foods from this answer">
                  {message.foods.map((food) => (
                    <div
                      key={food.name}
                      className="flex items-center gap-3 rounded-2xl border border-border px-3 py-2"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{food.name}</span>
                        <span className="block text-xs text-muted tabular-nums">
                          {Math.round(food.grams)} g · {Math.round(food.kcal)} kcal ·{" "}
                          {Math.round(food.protein_g)} g protein
                        </span>
                      </span>
                      <button
                        type="button"
                        className="btn-secondary min-h-9 shrink-0 px-3 text-xs"
                        aria-label={`Log ${food.name}`}
                        onClick={() => onLogFood(food)}
                      >
                        Log it
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
              {index === messages.length - 1 && message.suggestions?.length ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {message.suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      className="btn-secondary min-h-9 text-xs"
                      disabled={loading}
                      onClick={() => void send(suggestion)}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
          {loading && (
            <div className="flex gap-1 px-3 py-2" role="status" aria-label="Coach is thinking">
              {[0, 1, 2].map((dot) => (
                <span
                  key={dot}
                  className="h-2 w-2 animate-pulse rounded-full bg-muted"
                  style={{ animationDelay: `${dot * 150}ms` }}
                />
              ))}
            </div>
          )}
          <div ref={messagesEnd} />
        </div>
        <form
          className="flex items-end gap-2 border-t border-border pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <textarea
            ref={inputRef}
            aria-label="Ask your coach"
            placeholder="Ask about a food or your plan…"
            maxLength={500}
            rows={1}
            value={question}
            onChange={(event) => {
              setQuestion(event.target.value);
              // Grow with the text, up to about five lines.
              const box = event.currentTarget;
              box.style.height = "auto";
              box.style.height = `${Math.min(box.scrollHeight, 140)}px`;
            }}
            onKeyDown={(event) => {
              // With a hardware keyboard (iPad, Mac), Enter sends and Shift+Enter adds a line.
              // On a phone keyboard, Return keeps adding a line.
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing &&
                matchMedia("(pointer: fine)").matches
              ) {
                event.preventDefault();
                void send();
              }
            }}
            className="max-h-36 min-h-11 flex-1 resize-none rounded-2xl bg-surface-2 px-4 py-3 text-base outline-none focus:ring-2 focus:ring-brand"
          />
          <button
            type="submit"
            className="btn-primary min-h-11 px-4 text-sm"
            disabled={loading || !context || !question.trim()}
            aria-label="Send question"
          >
            Send
          </button>
        </form>
      </div>
    </Sheet>
  );
}
