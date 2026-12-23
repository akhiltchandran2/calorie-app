"use client";
import type { ReactNode } from "react";

export default function Gauge({
  value,
  goal,
  children,
  className = "",
  overIsBad = true,
}: {
  value: number;
  goal: number;
  // False when going over is fine (a bulk): the ring stays in its normal colour.
  overIsBad?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  const count = 51,
    pct = Math.max(0, Math.min(1, value / Math.max(goal, 1))),
    over = overIsBad && value > goal;
  return (
    <div
      className={`relative mx-auto aspect-[2/1] w-full max-w-[300px] ${className}`}
      role="img"
      aria-label={`${Math.round(value)} of ${goal} calories`}
    >
      <svg viewBox="0 0 220 120" className="h-full w-full overflow-visible">
        <defs>
          <linearGradient id="gauge-fill" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#d94f0b" />
            <stop offset="100%" stopColor="var(--brand)" />
          </linearGradient>
        </defs>
        {Array.from({ length: count }, (_, i) => {
          const a = ((-180 + (i * 180) / (count - 1)) * Math.PI) / 180;
          const x1 = 110 + 84 * Math.cos(a),
            y1 = 104 + 84 * Math.sin(a),
            x2 = 110 + 94 * Math.cos(a),
            y2 = 104 + 94 * Math.sin(a);
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={
                i / (count - 1) < pct ? (over ? "var(--danger)" : "url(#gauge-fill)") : "var(--surface-2)"
              }
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          );
        })}
        <path d="M110 2 105 10h10z" fill="var(--ink)" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">{children}</div>
    </div>
  );
}
