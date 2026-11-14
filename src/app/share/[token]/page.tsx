import { connection } from "next/server";
import { createClient } from "@supabase/supabase-js";

// Everything on this page depends on the link's token, so there is no static
// shell to prerender: render it on request.
export const instant = false;

export const metadata = {
  title: "Shared food and wellness summary | Snap & Track",
  robots: { index: false, follow: false },
  // The token is in the URL: never send it to other sites as a referrer.
  referrer: "no-referrer" as const,
};

type Meal = {
  day: string;
  time: string;
  meal_type: string;
  title: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
};
type Weight = { day: string; kg: number };
type Summary = {
  today: string;
  goals: { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
  meals: Meal[];
  weights: Weight[];
};

function Expired() {
  return (
    <main className="share-page mx-auto max-w-xl p-6">
      <section className="card p-6">
        <h1 className="text-xl font-bold">This link has expired or was revoked</h1>
      </section>
    </main>
  );
}

export default async function SharedSummaryPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  if (!/^sh_[0-9a-f]{48}$/.test(token)) return <Expired />;
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  const { data, error } = await db.rpc("shared_summary", {
    p_token_hash: await crypto.subtle
      .digest("SHA-256", new TextEncoder().encode(token))
      .then((hash) =>
        Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join(""),
      ),
  });
  if (error || !data) return <Expired />;

  const summary = data as Summary;
  const grouped = new Map<string, Meal[]>();
  for (const meal of summary.meals ?? []) grouped.set(meal.day, [...(grouped.get(meal.day) ?? []), meal]);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(`${summary.today}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - i);
    return date.toISOString().slice(0, 10);
  });

  return (
    <main className="share-page mx-auto max-w-2xl space-y-4 p-4 sm:p-6">
      <header>
        <p className="text-sm font-semibold text-muted">Snap &amp; Track</p>
        <h1 className="text-2xl font-bold">Shared summary</h1>
        <p className="text-sm text-muted">Read-only food and wellness overview</p>
      </header>
      <section className="card p-4">
        <h2 className="font-bold">Food · last 7 days</h2>
        {days.map((day) => {
          const meals = grouped.get(day) ?? [];
          const kcal = meals.reduce((total, meal) => total + Number(meal.kcal || 0), 0);
          return (
            <article key={day} className="mt-3 rounded-2xl bg-surface-2 p-3">
              <div className="flex justify-between gap-3">
                <h3 className="font-semibold">
                  {new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                    timeZone: "UTC",
                  })}
                </h3>
                <span className="text-sm">
                  {Math.round(kcal)} / {summary.goals?.kcal ?? "—"} kcal
                </span>
              </div>
              {meals.length ? (
                <ul className="mt-2 space-y-2">
                  {meals.map((meal, index) => (
                    <li key={`${meal.time}-${index}`} className="text-sm">
                      <div className="flex justify-between gap-3">
                        <span>
                          {meal.title || meal.meal_type} <span className="text-muted">· {meal.time}</span>
                        </span>
                        <span>{Math.round(meal.kcal)} kcal</span>
                      </div>
                      <p className="text-xs text-muted">
                        P {Math.round(meal.protein_g)}g · C {Math.round(meal.carbs_g)}g · F{" "}
                        {Math.round(meal.fat_g)}g
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted">No meals logged.</p>
              )}
            </article>
          );
        })}
      </section>
      <section className="card p-4">
        <h2 className="font-bold">Daily goals</h2>
        <p className="mt-2 text-sm text-muted">
          {summary.goals?.kcal ?? "—"} kcal · Protein {summary.goals?.protein_g ?? "—"}g · Carbs{" "}
          {summary.goals?.carbs_g ?? "—"}g · Fat {summary.goals?.fat_g ?? "—"}g
        </p>
      </section>
      <section className="card p-4">
        <h2 className="font-bold">Weight · last 30 days</h2>
        {summary.weights?.length ? (
          <ul className="mt-2 space-y-1">
            {summary.weights.map((weight) => (
              <li key={weight.day} className="flex justify-between text-sm">
                <span>{weight.day}</span>
                <span>{weight.kg} kg</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted">No weights recorded.</p>
        )}
      </section>
    </main>
  );
}
