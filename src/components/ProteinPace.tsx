"use client";

// Where protein stands against an even pace from 8 AM to 9 PM, and what's needed per
// meal to finish the day on goal. Quiet once the goal is met or the day is done.
export default function ProteinPace({ eaten, goal }: { eaten: number; goal: number }) {
  const now = new Date();
  const hour = now.getHours() + now.getMinutes() / 60;
  const left = goal - eaten;
  if (goal <= 0 || left <= 2 || hour < 8 || hour >= 21) return null;
  const expected = goal * Math.min(1, (hour - 8) / 13);
  const behind = Math.round(expected - eaten);
  const meals = hour < 11 ? 3 : hour < 16 ? 2 : 1;
  const per = Math.ceil(left / meals / 5) * 5;
  const onPace = behind <= Math.max(5, goal * 0.08);
  return (
    <p className="flex w-full items-start gap-2 px-1 text-sm text-muted md:justify-start" role="status">
      <span
        aria-hidden
        className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
        style={{ background: onPace ? "var(--protein)" : "var(--fat)" }}
      />
      <span>
        <b className="font-semibold text-foreground">
          {eaten <= 0 && onPace
            ? "Protein for today."
            : onPace
              ? "On pace for protein."
              : `${behind} g behind your protein pace.`}
        </b>{" "}
        {meals === 1
          ? `About ${per} g at dinner finishes the day.`
          : `About ${per} g at each of your next ${meals} meals finishes the day.`}
      </span>
    </p>
  );
}
