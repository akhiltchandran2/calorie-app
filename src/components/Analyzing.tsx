"use client";

import { useEffect, useState } from "react";
import Icon, { type IconName } from "@/components/ui/Icon";

// Playful "AI at work" visuals shown while /api/analyze runs. Purely cosmetic:
// the numbers that flicker here are random and never shown as results.

const LOADING_LINES = [
  "Sniffing the pixels…",
  "Counting every grain…",
  "Weighing it with my eyes…",
  "Consulting the snack oracle…",
];

// Fake detection boxes that pop in and out over the photo (percent of frame).
const RETICLES = [
  { left: 14, top: 22, w: 30, h: 34, label: "carbs?", delay: 0 },
  { left: 54, top: 14, w: 32, h: 30, label: "protein?", delay: 0.9 },
  { left: 36, top: 54, w: 34, h: 30, label: "fat?", delay: 1.8 },
];

// Overlay for the photo: filtered image look, dot grid, scan beam, corner
// brackets, detection boxes and a rotating status line.
export function AnalyzingOverlay() {
  const [line, setLine] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setLine((l) => (l + 1) % LOADING_LINES.length), 1600);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="analyze-overlay absolute inset-0">
      <div className="analyze-grid" aria-hidden />
      <div className="scan-beam" aria-hidden />
      {(["tl", "tr", "bl", "br"] as const).map((c) => (
        <span key={c} className={`analyze-corner analyze-corner-${c}`} aria-hidden />
      ))}
      {RETICLES.map((r) => (
        <div
          key={r.label}
          className="analyze-reticle"
          style={{
            left: `${r.left}%`,
            top: `${r.top}%`,
            width: `${r.w}%`,
            height: `${r.h}%`,
            animationDelay: `${r.delay}s`,
          }}
          aria-hidden
        >
          <span>{r.label}</span>
        </div>
      ))}
      <div className="absolute inset-x-0 bottom-4 flex justify-center">
        <p
          key={line}
          className="analyze-status rounded-full bg-black/55 px-4 py-1.5 text-sm font-semibold text-white backdrop-blur-md"
          aria-live="polite"
        >
          {LOADING_LINES[line]}
        </p>
      </div>
    </div>
  );
}

type Step = { icon: IconName; label: string; unit: string; max: number };

const STEPS: Step[] = [
  { icon: "meal", label: "Spotting foods", unit: "items", max: 6 },
  { icon: "target", label: "Estimating portions", unit: "g", max: 600 },
  { icon: "flame", label: "Counting calories", unit: "kcal", max: 900 },
  { icon: "food-protein", label: "Measuring protein", unit: "g", max: 60 },
  { icon: "food-grain", label: "Weighing carbs", unit: "g", max: 120 },
  { icon: "food-snack", label: "Checking fat", unit: "g", max: 50 },
  { icon: "food-veg", label: "Fiber, sugar & sodium", unit: "mg", max: 900 },
];

const STEP_MS = 1100;

// Checklist under the photo. Steps tick off one by one; the active one shows
// scrambling digits. The last step stays active until the result arrives.
export function AnalyzingChecklist() {
  const [active, setActive] = useState(0);
  const [scramble, setScramble] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setActive((a) => Math.min(STEPS.length - 1, a + 1)), STEP_MS);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setScramble(Math.random()), 70);
    return () => clearInterval(t);
  }, []);

  // Eases toward 100% but never reaches it until the real result replaces this.
  const progress = Math.min(94, ((active + 1) / STEPS.length) * 90);

  return (
    <section className="card space-y-1 p-4" aria-label="Analyzing meal" aria-busy>
      <div className="mb-3 flex items-center justify-between">
        <p className="section-label">AI is checking</p>
        <span className="text-xs tabular-nums text-muted">{Math.round(progress)}%</span>
      </div>
      <div className="mb-3 h-1 overflow-hidden rounded-full bg-surface-2">
        <div
          className="h-full rounded-full bg-brand transition-[width] duration-700 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>
      <ul className="space-y-0.5">
        {STEPS.map((step, i) => {
          const done = i < active;
          const current = i === active;
          return (
            <li
              key={step.label}
              className={`analyze-step flex items-center gap-3 rounded-xl px-2 py-1.5 transition-opacity duration-300 ${
                i > active ? "opacity-35" : "opacity-100"
              } ${current ? "bg-surface-2" : ""}`}
            >
              <span
                className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${
                  done ? "bg-ink text-[var(--ink-fg)]" : "bg-surface-2 text-muted"
                } ${current ? "analyze-pulse text-brand" : ""}`}
              >
                <Icon name={done ? "check" : step.icon} size={15} />
              </span>
              <span className="flex-1 truncate text-sm">{step.label}</span>
              <span className="w-20 text-right text-xs tabular-nums text-muted">
                {done ? "done" : current ? `${Math.round(scramble * step.max)} ${step.unit}` : ""}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
