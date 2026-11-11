"use client";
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
  const r = 24,
    c = 2 * Math.PI * r,
    pct = Math.min(1, value / Math.max(goal, 1));
  return (
    <div
      className="flex min-w-0 items-center gap-2"
      aria-label={`${label}: ${Math.round(value)} of ${goal} grams`}
    >
      <svg viewBox="0 0 56 56" className="h-12 w-12 shrink-0 -rotate-90" aria-hidden="true">
        <circle cx="28" cy="28" r={r} fill="none" stroke={color} opacity=".15" strokeWidth="5" />
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition: "stroke-dashoffset 700ms ease" }}
        />
      </svg>
      <div className="min-w-0">
        <div className="text-xs font-semibold">{label}</div>
        <div className="text-xs text-muted tabular-nums">
          {Math.round(value)}/{goal}g
        </div>
      </div>
    </div>
  );
}
