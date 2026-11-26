"use client";

import { useEffect, useRef, useState } from "react";
import FoodSearch from "@/components/FoodSearch";
import Icon from "@/components/ui/Icon";
import { apiHeaders } from "@/lib/api";
import { getUsualFoods } from "@/lib/data";
import { feedback, setRecordingAudio } from "@/lib/feedback";
import { applyFood, type FoodSuggestion } from "@/lib/foods";
import { emptyItem, toDraft, type DraftItem } from "@/lib/nutrition";
import { useSnackError } from "@/lib/snackbar";

const MAX_SECONDS = 30;

// The one box for typed meals. Type a food and pick a suggestion to add it
// with your usual portion, or type a whole meal ("2 idlis, sambar and tea")
// and press Return to have AI split it into items. The mic does the same by
// voice, and your usual foods sit underneath as one-tap chips.
export default function QuickAdd({
  onAdd,
  added,
  autoFocus,
}: {
  onAdd: (items: DraftItem[], title?: string) => void;
  added: string[];
  autoFocus?: boolean;
}) {
  const [text, setTextState] = useState("");
  // The recorder's stop handler reads the latest typed text, not the text at start.
  const textRef = useRef("");
  const setText = (value: string) => {
    textRef.current = value;
    setTextState(value);
  };
  const [usual, setUsual] = useState<FoodSuggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  useSnackError(error);
  const input = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let live = true;
    getUsualFoods()
      .then((foods) => live && setUsual(foods))
      .catch(() => {});
    return () => {
      live = false;
      if (timer.current) clearInterval(timer.current);
      if (recorder.current?.state === "recording") recorder.current.stop();
    };
  }, []);

  function addFood(food: FoodSuggestion) {
    feedback("pop", 8);
    onAdd([applyFood(emptyItem(), food)]);
    setText("");
    input.current?.focus();
  }

  async function describe(description: string, audio?: Blob) {
    setBusy(true);
    setError("");
    try {
      const body = audio
        ? { text: description, audio: { data: await blobBase64(audio), mimeType: audio.type } }
        : { text: description };
      const response = await fetch("/api/describe", {
        method: "POST",
        headers: await apiHeaders(),
        body: JSON.stringify(body),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Couldn't read that meal");
      const items = (json.items as Parameters<typeof toDraft>[0][]).map((item) => toDraft(item, "manual"));
      if (!items.length) throw new Error("That doesn't sound like food. Try naming what you ate.");
      feedback("pop", 8);
      onAdd(items, json.meal_title);
      setText("");
      input.current?.focus();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that meal");
    } finally {
      setBusy(false);
    }
  }

  async function startRecording() {
    setError("");
    let stream: MediaStream | null = null;
    try {
      if (!navigator.mediaDevices || typeof MediaRecorder === "undefined") throw new Error("unsupported");
      setRecordingAudio(true);
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const live = stream;
      const mimeType = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((type) =>
        MediaRecorder.isTypeSupported(type),
      );
      const media = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks: Blob[] = [];
      recorder.current = media;
      media.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      media.onstop = () => {
        if (timer.current) clearInterval(timer.current);
        timer.current = null;
        setRecording(false);
        live.getTracks().forEach((track) => track.stop());
        setRecordingAudio(false);
        const blob = new Blob(chunks, { type: media.mimeType || "audio/mp4" });
        if (blob.size) void describe(textRef.current.trim(), blob);
      };
      media.start();
      setRecording(true);
      setSeconds(0);
      timer.current = setInterval(
        () =>
          setSeconds((n) => {
            if (n >= MAX_SECONDS - 1 && media.state === "recording") media.stop();
            return n + 1;
          }),
        1000,
      );
    } catch (e) {
      stream?.getTracks().forEach((track) => track.stop());
      setRecordingAudio(false);
      setError(micError(e));
    }
  }

  function stopRecording() {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }

  const taken = new Set(added.map((name) => name.trim().toLowerCase()));
  const chips = usual.filter((food) => !taken.has(food.name.trim().toLowerCase()));
  const empty = added.length === 0;

  return (
    <section className="card p-3" aria-label="Add food">
      <div className="flex items-center gap-2">
        <Icon name="plus" size={20} className="shrink-0 text-brand" />
        <FoodSearch
          inputRef={input}
          value={text}
          onChange={setText}
          onPick={addFood}
          onAi={(query) => describe(query)}
          aiLabel={(query) => `Add “${query}” with AI`}
          placeholder={empty ? "What did you eat?" : "Add another food"}
          autoFocus={autoFocus}
          className="min-h-11 w-full bg-transparent text-lg font-semibold outline-none placeholder:font-medium placeholder:text-muted"
        />
        <button
          type="button"
          onClick={recording ? stopRecording : startRecording}
          disabled={busy}
          aria-label={recording ? "Stop recording" : "Say what you ate"}
          className={`grid size-11 shrink-0 place-items-center rounded-full transition-colors ${
            recording ? "bg-danger text-white" : "bg-surface-2 text-foreground"
          }`}
        >
          <Icon name={recording ? "close" : "mic"} size={20} />
        </button>
      </div>

      {(busy || recording) && (
        <p className="mt-2 flex items-center gap-2 px-1 text-sm text-muted" aria-live="polite">
          <span
            className={`size-2 rounded-full ${recording ? "animate-pulse bg-danger" : "animate-pulse bg-brand"}`}
          />
          {recording
            ? `Listening · 0:${String(seconds).padStart(2, "0")} · tap stop when done`
            : "Reading your meal…"}
        </p>
      )}

      {!busy && !recording && empty && !text && (
        <p className="mt-1 px-1 text-sm text-muted">
          One food, or a whole meal like “2 idlis, sambar and a tea”. Press Return to add it.
        </p>
      )}

      {!text && !busy && !recording && chips.length > 0 && (
        <div className="-mx-3 mt-3 px-3">
          <p className="mb-2 px-1 text-xs font-semibold text-muted">Your usual</p>
          <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
            {chips.map((food) => (
              <button
                key={food.name}
                type="button"
                onClick={() => addFood(food)}
                className="chip shrink-0 gap-1.5"
              >
                <span className="max-w-40 truncate">{food.name}</span>
                <span className="tabular-nums text-muted">
                  {Math.round(((food.typicalGrams ?? 100) * food.per100.kcal) / 100)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

// Says why recording didn't start, so the fix is clear.
function micError(e: unknown) {
  const name = e instanceof Error ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Microphone is blocked. Allow it in Settings → Apps → Safari → Microphone, then reopen the app.";
  if (name === "NotFoundError") return "No microphone found on this device.";
  if (name === "NotReadableError" || name === "AbortError")
    return "The microphone is busy in another app. Close it and try again.";
  if (e instanceof Error && e.message === "unsupported")
    return "This browser can't record audio. Type your meal instead.";
  return `Couldn't start the microphone (${name || "unknown error"}). Type your meal instead.`;
}

function blobBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
