"use client";

import { useEffect, useRef, useState } from "react";
import Sheet from "@/components/ui/Sheet";
import Icon from "@/components/ui/Icon";
import { supabase } from "@/lib/supabase";
import { toDraft, type DraftItem } from "@/lib/nutrition";

export default function DescribeMeal({
  open,
  onClose,
  onResult,
}: {
  open: boolean;
  onClose: () => void;
  onResult: (r: { title: string; items: DraftItem[] }) => void;
}) {
  const [text, setText] = useState("");
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(
    () => () => {
      recorder.current?.stop();
      if (timer.current) clearInterval(timer.current);
    },
    [],
  );

  async function submit(audio?: Blob) {
    setLoading(true);
    setError("");
    try {
      const { data } = await supabase.auth.getSession();
      const body = audio
        ? { text: text.trim(), audio: { data: await blobBase64(audio), mimeType: audio.type } }
        : { text: text.trim() };
      const response = await fetch("/api/describe", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${data.session?.access_token ?? ""}`,
        },
        body: JSON.stringify(body),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Could not describe meal");
      onResult({
        title: json.meal_title,
        items: json.items.map((item: Parameters<typeof toDraft>[0]) => toDraft(item, "manual")),
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not describe meal");
    } finally {
      setLoading(false);
    }
  }

  async function startRecording() {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((type) =>
        MediaRecorder.isTypeSupported(type),
      );
      const media = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorder.current = media;
      chunks.current = [];
      media.ondataavailable = (event) => {
        if (event.data.size) chunks.current.push(event.data);
      };
      media.onstop = () => {
        if (timer.current) clearInterval(timer.current);
        timer.current = null;
        setRecording(false);
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunks.current, { type: media.mimeType || "audio/mp4" });
        if (blob.size) void submit(blob);
      };
      media.start();
      setRecording(true);
      setSeconds(0);
      timer.current = setInterval(
        () =>
          setSeconds((n) => {
            if (n >= 29) media.stop();
            return n + 1;
          }),
        1000,
      );
    } catch {
      setError("Microphone access is unavailable. Type your meal instead.");
    }
  }

  function stopRecording() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setRecording(false);
    if (recorder.current?.state === "recording") recorder.current.stop();
  }

  return (
    <Sheet open={open} onClose={onClose} title="Describe your meal">
      <label htmlFor="meal-description" className="mb-2 block text-sm font-semibold">
        What did you eat?
      </label>
      <textarea
        id="meal-description"
        maxLength={500}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="e.g. 2 idlis with sambar and a cup of tea"
        className="field min-h-28 w-full resize-y p-3"
      />
      <p className="mt-2 text-sm text-muted">
        Try: “puttu with kadala curry” or “rice, fish curry, and thoran.”
      </p>
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          className="btn-secondary min-h-11 flex-1"
          disabled={loading}
          onClick={recording ? stopRecording : startRecording}
        >
          <span className="inline-flex items-center gap-2">
            <Icon name={recording ? "close" : "meal"} />
            {recording ? `Stop · 0:${String(seconds).padStart(2, "0")}` : "Record voice"}
          </span>
        </button>
        <button
          type="button"
          className="btn-primary min-h-11 flex-1"
          disabled={loading || recording || !text.trim()}
          onClick={() => void submit()}
        >
          {loading ? "Working…" : "Continue"}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
    </Sheet>
  );
}

function blobBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
