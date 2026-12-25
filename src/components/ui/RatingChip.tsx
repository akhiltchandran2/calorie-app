import type { Rating } from "@/lib/rating";

// Tint by tone, mixed into the surface so it stays quiet next to the kcal figure.
const TINT: Record<Rating["tone"], string> = {
  great: "var(--protein)",
  good: "color-mix(in oklab, var(--protein) 55%, var(--muted))",
  okay: "var(--muted)",
  low: "var(--danger)",
};

// The food's score out of 10. "full" adds the label, for detail views.
export default function RatingChip({ rating, full = false }: { rating: Rating; full?: boolean }) {
  const tint = TINT[rating.tone];
  return (
    <span
      className="rating-chip inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums"
      style={{ color: tint, background: `color-mix(in oklab, ${tint} 14%, transparent)` }}
      aria-label={`Rated ${rating.score} out of 10, ${rating.label}`}
      title={rating.reasons.join(" · ") || rating.label}
    >
      {rating.score}
      {full && <span className="font-semibold">{rating.label}</span>}
    </span>
  );
}
