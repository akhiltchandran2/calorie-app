"use client";
import { useCountUp } from "./CountUp";

export default function MacroRing({
  label,
  value,
  goal,
  color,
}: {
  label: string;
  value: number;
  goal: number;
  color: string;
}) {
  const r = 20,
    c = 2 * Math.PI * r,
    shown = useCountUp(value),
    // The ring fills with the counting number, so both move together.
    pct = Math.min(1, shown / Math.max(goal, 1));
  return (
    <div
      className="flex min-w-0 items-center gap-2"
      aria-label={`${label}: ${Math.round(value)} of ${goal} grams`}
    >
      <svg viewBox="0 0 56 56" className="h-9 w-9 shrink-0 -rotate-90" aria-hidden="true">
        <circle cx="28" cy="28" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="4" />
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
        />
      </svg>
      <div className="min-w-0">
        <div className="text-xs font-semibold">{label}</div>
        <div className="text-xs text-muted tabular-nums">
          {Math.round(shown)}/{goal}g
        </div>
      </div>
    </div>
  );
}
