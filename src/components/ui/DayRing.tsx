// How full a day was: a small ring that fills toward the budget, red when
// over it, and a faint empty ring when nothing was logged.
export default function DayRing({ pct, over }: { pct: number; over: boolean }) {
  return (
    <svg viewBox="0 0 14 14" className="size-3.5 -rotate-90" aria-hidden>
      <circle cx="7" cy="7" r="5.25" fill="none" stroke="currentColor" strokeWidth="2" opacity={0.25} />
      {pct > 0 && (
        <circle
          cx="7"
          cy="7"
          r="5.25"
          fill="none"
          stroke={over ? "var(--danger)" : "currentColor"}
          strokeWidth="2"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={`${Math.max(8, pct * 100)} 100`}
        />
      )}
    </svg>
  );
}
