"use client";

import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import Icon from "@/components/ui/Icon";
import { supabase } from "@/lib/supabase";
import type { FoodSuggestion } from "@/lib/foods";

export default function BarcodeScanner({
  onClose,
  onFound,
}: {
  onClose: () => void;
  onFound: (food: FoodSuggestion) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const reader = new BrowserMultiFormatReader();
    void reader
      .decodeFromVideoDevice(undefined, video.current!, (result, _error, controls) => {
        stop.current = () => controls.stop();
        if (result && active) {
          active = false;
          controls.stop();
          void lookup(result.getText());
        }
      })
      .catch(() => {
        if (active) setError("Camera unavailable. Type the barcode below.");
      });
    return () => {
      active = false;
      stop.current?.();
    };
    // The scanner mounts once; video ref is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function lookup(value: string) {
    setError("");
    if (!/^\d{8,14}$/.test(value)) {
      setError("Barcode must contain 8–14 digits.");
      return;
    }
    setLoading(true);
    try {
      const { data } = await supabase.auth.getSession();
      const response = await fetch(`/api/barcode?code=${encodeURIComponent(value)}`, {
        headers: { authorization: `Bearer ${data.session?.access_token ?? ""}` },
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Product not found");
      onFound(json as FoodSuggestion);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Product not found");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      className="fixed inset-0 z-[60] flex flex-col bg-black text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Barcode scanner"
    >
      <header className="flex min-h-14 items-center justify-between px-4">
        <h1 className="text-lg font-bold">Scan barcode</h1>
        <button onClick={onClose} aria-label="Close scanner" className="min-h-11 min-w-11">
          <Icon name="close" />
        </button>
      </header>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <video ref={video} muted playsInline className="h-full w-full object-cover" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-[10%] right-[10%] top-1/2 h-36 -translate-y-1/2 rounded-2xl border-2 border-white/80"
        />
      </div>
      <section className="bg-background px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 text-ink">
        <p className="mb-3 text-sm text-muted">Place the barcode inside the frame, or type its digits.</p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void lookup(code);
          }}
          className="flex gap-2"
        >
          <input
            className="field min-w-0 flex-1"
            inputMode="numeric"
            autoComplete="off"
            maxLength={14}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
            placeholder="8–14 digit code"
            aria-label="Barcode digits"
          />
          <button className="btn-primary min-h-11 px-4" disabled={loading || code.length < 8}>
            {loading ? "Looking…" : "Find"}
          </button>
        </form>
        {error && (
          <div className="mt-3 flex items-center justify-between gap-2 text-sm" role="alert">
            <span>{error}</span>
            <button className="underline" onClick={() => setError("")}>
              Try again
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
