"use client";

import { useEffect, useState } from "react";
import Icon from "@/components/ui/Icon";
import { useViewport } from "@/lib/useViewport";
import { lockScroll } from "@/lib/scrollLock";

// Full-screen "AI at work" view shown while /api/analyze runs. A beam sweeps
// over the photo; above it the photo turns into a glowing edge sketch (Sobel
// edges computed on the device), with sparkles on the strongest edges. Below,
// a checklist ticks through the steps. Purely cosmetic: the flickering
// numbers are random and never shown as results.

const STEPS = ["Finding the foods", "Estimating portions", "Counting calories & macros", "Double-checking"];
const STEP_MS = 1400;

type Sketch = { mask: string; width: number; height: number; sparkles: { x: number; y: number }[] };

// Edge map of the photo as a PNG whose alpha is edge strength, plus a few
// strong-edge points (in percent) for sparkles.
async function sketchPhoto(src: string): Promise<Sketch> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const scale = Math.min(1, 480 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(3, Math.round(img.naturalWidth * scale));
  const h = Math.max(3, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.filter = "blur(1px)";
  ctx.drawImage(img, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h);
  const d = px.data;

  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) gray[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;

  const mag = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx =
        gray[i - w + 1] +
        2 * gray[i + 1] +
        gray[i + w + 1] -
        gray[i - w - 1] -
        2 * gray[i - 1] -
        gray[i + w - 1];
      const gy =
        gray[i + w - 1] +
        2 * gray[i + w] +
        gray[i + w + 1] -
        gray[i - w - 1] -
        2 * gray[i - w] -
        gray[i - w + 1];
      mag[i] = Math.hypot(gx, gy);
    }
  }

  // Thresholds from the image itself so dark and bright photos both read.
  const sorted = Float32Array.from(mag).sort();
  const low = sorted[Math.floor(sorted.length * 0.8)] || 1;
  const high = Math.max(low + 1, sorted[Math.floor(sorted.length * 0.985)]);

  const strong: number[] = [];
  for (let i = 0; i < w * h; i++) {
    const a = Math.min(1, Math.max(0, (mag[i] - low) / (high - low)));
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255;
    d[i * 4 + 3] = Math.round(Math.sqrt(a) * 255); // sqrt lifts faint edges
    if (mag[i] >= high) strong.push(i);
  }
  ctx.putImageData(px, 0, 0);

  const sparkles = Array.from({ length: Math.min(18, strong.length) }, () => {
    const i = strong[Math.floor(Math.random() * strong.length)];
    return { x: ((i % w) / w) * 100, y: (Math.floor(i / w) / h) * 100 };
  });
  return { mask: canvas.toDataURL("image/png"), width: w, height: h, sparkles };
}

// onSkip: a saved photo can be discarded instead of waiting for its analysis.
export function AnalyzingScreen({
  photoUrl,
  onCancel,
  onSkip,
}: {
  photoUrl: string;
  onCancel: () => void;
  onSkip?: () => void;
}) {
  const [sketch, setSketch] = useState<Sketch | null>(null);
  const [step, setStep] = useState(0);
  const [tick, setTick] = useState(0);
  const view = useViewport();

  useEffect(() => {
    let live = true;
    sketchPhoto(photoUrl)
      .then((s) => live && setSketch(s))
      .catch(() => {}); // no sketch: the plain photo and beam still show
    return () => {
      live = false;
    };
  }, [photoUrl]);

  useEffect(() => {
    const t = setInterval(() => setStep((s) => Math.min(STEPS.length - 1, s + 1)), STEP_MS);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setTick((n) => n + 1), 90);
    return () => clearInterval(t);
  }, []);

  // Lock page scroll behind the full-screen layer.
  useEffect(() => {
    return lockScroll();
  }, []);

  // A box the size of the photo scaled to cover the screen, so the sketch,
  // sparkles and beam line up with the photo.
  const s = sketch && view.w ? Math.max(view.w / sketch.width, view.h / sketch.height) : 0;
  const box = s
    ? { width: sketch!.width * s, height: sketch!.height * s }
    : { width: "100%", height: "100%" };

  const rand = (max: number, salt: number) =>
    Math.round(((Math.sin(tick * 12.9898 + salt * 78.233) + 1) / 2) * max);
  const readouts = [
    { label: "kcal", value: rand(900, 1) },
    { label: "protein", value: `${rand(60, 2)}g` },
    { label: "carbs", value: `${rand(120, 3)}g` },
    { label: "fat", value: `${rand(50, 4)}g` },
  ];

  return (
    <div
      className="analyze-screen fixed inset-0 z-40 overflow-hidden bg-black"
      role="dialog"
      aria-label="Analyzing meal"
    >
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" style={box}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photoUrl} alt="" className="analyze-photo h-full w-full object-cover" />
      </div>
      {sketch && (
        // Clipped to the screen (not the photo box) so it tracks the beam.
        <div className="analyze-reveal absolute inset-0" aria-hidden>
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" style={box}>
            <div className="absolute inset-0 bg-black/85" />
            {/* Glow sits on a wrapper: a filter on the masked layer itself is masked away. */}
            <div className="analyze-glow absolute inset-0">
              <div
                className="analyze-edges absolute inset-0"
                style={{ maskImage: `url(${sketch.mask})`, WebkitMaskImage: `url(${sketch.mask})` }}
              />
            </div>
            {sketch.sparkles.map((p, i) => (
              <span
                key={i}
                className="analyze-sparkle"
                style={{ left: `${p.x}%`, top: `${p.y}%`, animationDelay: `${(i * 0.37) % 2.4}s` }}
              />
            ))}
          </div>
        </div>
      )}
      <div className="analyze-beam" aria-hidden />

      <div className="absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-black via-black/80 to-transparent" />

      <button
        onClick={onCancel}
        aria-label="Cancel"
        className="absolute left-4 top-[max(1rem,env(safe-area-inset-top))] grid h-11 w-11 place-items-center rounded-full bg-black/50 text-white backdrop-blur-md"
      >
        <Icon name="close" />
      </button>
      {onSkip && (
        <button
          onClick={onSkip}
          className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] flex h-11 items-center gap-2 rounded-full bg-black/50 px-4 text-sm font-semibold text-white backdrop-blur-md"
        >
          <Icon name="trash" size={18} />
          Skip and discard
        </button>
      )}

      <div className="absolute inset-x-0 bottom-0 mx-auto max-w-sm px-6 pb-[max(2.5rem,env(safe-area-inset-bottom))] text-white">
        <p key={step} className="analyze-title text-center text-2xl font-semibold" aria-live="polite">
          {STEPS[step]}
        </p>
        <div className="mt-3 flex justify-center gap-2" aria-hidden>
          {readouts.map((r) => (
            <span
              key={r.label}
              className="min-w-[4.6rem] rounded-full bg-white/10 px-2.5 py-1 text-center text-[11px] tabular-nums text-white/80 backdrop-blur-md"
            >
              {r.value} <span className="text-white/45">{r.label}</span>
            </span>
          ))}
        </div>
        <ul className="mx-auto mt-6 w-fit space-y-3">
          {STEPS.map((label, i) => {
            const done = i < step;
            const current = i === step;
            return (
              <li
                key={label}
                className={`flex items-center gap-3 text-[15px] transition-opacity duration-300 ${
                  done || current ? "opacity-100" : "opacity-45"
                }`}
              >
                <span
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                    done ? "bg-[var(--accent)] text-[var(--accent-fg)]" : "border-2 border-white/70"
                  }`}
                >
                  {done ? (
                    <Icon name="check" size={14} />
                  ) : current ? (
                    <span className="analyze-dot h-2 w-2 rounded-full bg-[var(--accent)]" />
                  ) : null}
                </span>
                {label}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
