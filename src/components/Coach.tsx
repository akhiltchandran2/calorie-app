"use client";

import { useEffect, useRef, useState } from "react";
import Sheet from "@/components/ui/Sheet";
import { apiHeaders } from "@/lib/api";
import { buildCoachContext } from "@/lib/coach";
import { snackError } from "@/lib/snackbar";

type Message = { role: "user" | "assistant"; content: string; suggestions?: string[] };
const STARTERS = [
  "What should I eat with what's left?",
  "How was my week?",
  "High-protein Kerala snack ideas",
];

export default function Coach({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <CoachSession onClose={onClose} />;
}

function CoachSession({ onClose }: { onClose: () => void }) {
  const [context, setContext] = useState<Awaited<ReturnType<typeof buildCoachContext>> | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [contextLoading, setContextLoading] = useState(true);
  const messagesEnd = useRef<HTMLDivElement>(null);
  const retry = useRef<(() => void) | null>(null);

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
    messagesEnd.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const send = async (value = question) => {
    const text = value.trim();
    if (!text || !context || loading) return;
    const nextMessages: Message[] = [...messages, { role: "user", content: text }];
    setMessages(nextMessages);
    setQuestion("");
    setLoading(true);
    const attempt = async () => {
      try {
        const response = await fetch("/api/coach", {
          method: "POST",
          headers: await apiHeaders(),
          body: JSON.stringify({
            question: text,
            context,
            history: messages.slice(-12).map(({ role, content }) => ({ role, content: content.slice(-500) })),
          }),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Couldn't get a coach reply.");
        setMessages((current) => [
          ...current,
          { role: "assistant", content: body.answer, suggestions: body.suggestions },
        ]);
        retry.current = null;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Couldn't get a coach reply.";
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

  return (
    <Sheet open onClose={onClose} title="Coach">
      <div className="flex min-h-[55dvh] flex-col">
        <div className="flex-1 space-y-3 pb-4" aria-live="polite">
          {!messages.length && (
            <div className="space-y-2" aria-label="Starter questions">
              {STARTERS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  className="btn-secondary min-h-10 w-full text-left text-sm"
                  disabled={!context}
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
                className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm ${message.role === "user" ? "ml-auto bg-brand text-white" : "bg-surface-2"}`}
              >
                {message.content}
              </div>
              {message.suggestions?.length ? (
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
          {contextLoading && (
            <p className="text-sm text-muted" role="status">
              Loading your log…
            </p>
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
            aria-label="Ask your coach"
            placeholder="Ask about your food log…"
            maxLength={500}
            rows={2}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            className="min-h-11 flex-1 resize-none rounded-2xl bg-surface-2 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-brand"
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
