"use client";

import { useEffect, useMemo, useState } from "react";
import RawDay from "@/components/RawDay";
import VividDay from "@/components/VividDay";
import ActivityCard from "@/components/ActivityCard";
import type { DayExtras } from "@/components/dayExtras";
import TabBar from "@/components/ui/TabBar";
import Coach, { seedCoachConversation } from "@/components/Coach";
import Review from "@/components/Review";
import Me, { type MeSection } from "@/components/screens/Me";
import History from "@/components/History";
import Patterns from "@/components/Patterns";
import Reminders from "@/components/Reminders";
import { toDraft } from "@/lib/nutrition";
import type { Goals, Meal, MealItem } from "@/lib/data";
import { scoreDayMeals } from "@/lib/score";

// Made-up meals so the screens can be looked at without an account. Query:
//   ?theme=light|dark  &skin=vivid|raw|minimal|classic  &empty=1
const item = (name: string, grams: number, kcal: number, p: number, c: number, f: number): MealItem => ({
  id: name,
  name,
  grams,
  kcal,
  protein_g: p,
  carbs_g: c,
  fat_g: f,
  fiber_g: 3,
  sugar_g: 4,
  sodium_mg: 300,
});
const at = (h: number, m = 0) => {
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};
const demo = (): Meal[] => [
  {
    id: "b",
    eaten_at: at(8, 20),
    meal_type: "breakfast",
    photo_path: null,
    photo_url: null,
    title: "Puttu and kadala curry",
    note: null,
    meal_items: [
      item("Puttu", 150, 280, 6, 58, 2),
      item("Kadala curry", 180, 240, 12, 30, 8),
      item("Chai, unsweetened", 150, 30, 2, 3, 1),
    ],
  },
  {
    id: "l",
    eaten_at: at(13, 5),
    meal_type: "lunch",
    photo_path: null,
    photo_url: null,
    title: "Kerala meals with fish fry",
    note: null,
    meal_items: [
      item("Matta rice", 250, 340, 7, 75, 1),
      item("Fish fry", 120, 260, 24, 4, 16),
      item("Sambar", 200, 120, 6, 18, 3),
    ],
  },
  {
    id: "s",
    eaten_at: at(17, 30),
    meal_type: "snack",
    photo_path: null,
    photo_url: null,
    title: null,
    note: null,
    meal_items: [item("Whey protein shake", 300, 180, 25, 9, 3)],
  },
];
const GOALS: Goals = { goal_kcal: 2200, goal_protein_g: 130, goal_carbs_g: 250, goal_fat_g: 70 };

export default function Preview() {
  const [coach, setCoach] = useState(false);
  const [init, setInit] = useState<{ params: URLSearchParams; today: Date } | null>(null);
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    const root = document.documentElement;
    root.dataset.theme = p.get("theme") === "light" ? "light" : "dark";
    const skin = p.get("skin") ?? "vivid";
    root.dataset.style = skin === "classic" ? "classic" : "minimal";
    if (skin === "raw" || skin === "vivid") root.dataset.skin = skin;
    else delete root.dataset.skin;
    document.getElementById("splash")?.remove();
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the query and the date once on load
    setInit({ params: p, today: d });
  }, []);
  const params = init?.params ?? null;
  const today = init?.today ?? null;
  const meals = useMemo(() => (!params || params.get("empty") ? [] : demo()), [params]);
  const scores = useMemo(() => scoreDayMeals(meals, GOALS, "gain"), [meals]);
  // Two weeks of made-up daily totals for the week and insights tiles.
  const insightDays = useMemo(() => {
    if (!today) return [];
    return Array.from({ length: 14 }, (_, i) => {
      const d = new Date(today);
      d.setDate(d.getDate() - 13 + i);
      const kcal = 1700 + ((i * 263) % 700);
      return {
        date: d.toLocaleDateString("en-CA"),
        meals: 3,
        kcal,
        protein_g: 90 + ((i * 17) % 50),
        carbs_g: kcal * 0.12,
        fat_g: kcal * 0.03,
        fiber_g: 18 + (i % 9),
        sugar_g: 40,
        sodium_mg: 1800 + ((i * 91) % 900),
      };
    });
  }, [today]);
  const week = useMemo(() => {
    if (!today) return [];
    const monday = new Date(today);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(d.getDate() + i);
      const key = d.toLocaleDateString("en-CA");
      // Today matches the demo meals, as it does in the app.
      const todayKcal = meals.reduce((n, m) => n + m.meal_items.reduce((k, it) => k + it.kcal, 0), 0);
      const kcal = key === today.toLocaleDateString("en-CA") ? todayKcal : 1400 + ((i * 337) % 900);
      return { date: key, kcal: d <= today ? kcal : 0 };
    });
  }, [today, meals]);
  if (!params || !today) return null;
  // ?screen=patterns: the "What pushes you over" card and Meal reminders with sample data.
  if (params.get("screen") === "patterns")
    return (
      <main className="mx-auto flex w-[390px] max-w-full flex-col gap-4 px-4 py-6">
        <Patterns
          goal={1860}
          demo={{
            loggedDays: 28,
            overDays: 14,
            weekdays: [
              [1691, 4, 1],
              [1990, 4, 3],
              [1784, 4, 1],
              [2150, 4, 2],
              [1984, 4, 2],
              [2127, 4, 3],
              [1770, 4, 2],
            ].map(([avg, logged, over], i) => ({
              label: new Date(2024, 0, i + 1).toLocaleDateString(undefined, { weekday: "short" }),
              avg,
              logged,
              over,
            })),
            meals: [
              { type: "snack", usual: 132, onOver: 441, delta: 309 },
              { type: "dinner", usual: 397, onOver: 664, delta: 267 },
              { type: "lunch", usual: 582, onOver: 632, delta: 50 },
              { type: "breakfast", usual: 482, onOver: 527, delta: 45 },
            ],
          }}
        />
        <Reminders demo />
      </main>
    );
  if (params.get("screen") === "history")
    return <History open onClose={() => {}} onSelect={() => {}} goal={2200} />;
  if (params.get("screen") === "me")
    return (
      <div className="mx-auto w-[390px] max-w-full">
        <Me
          initialSection={(params.get("section") as MeSection | null) ?? undefined}
          demo={{
            email: "priya.ramachandran.workouts@example.com",
            avatarUrl: params.get("nophoto") ? null : DEMO_PHOTO,
          }}
        />
      </div>
    );
  // ?screen=activity: the Apple Health card with sample steps, a workout and last night's sleep.
  if (params.get("screen") === "activity")
    return (
      <main className="mx-auto w-[390px] max-w-full px-4 pt-6">
        <ActivityCard
          day={today.toLocaleDateString("en-CA")}
          start={today}
          demo={{
            activity: {
              active_kcal: 420,
              steps: 8640,
              exercise_min: 46,
              sleep_min: params.get("nosleep") ? null : 445,
              synced_at: new Date(today.getTime() + 9 * 3600000).toISOString(),
            },
            workouts: [
              {
                id: "w1",
                name: "Strength training",
                started_at: new Date(today.getTime() + 18.5 * 3600000).toISOString(),
                duration_min: 62,
                kcal: 310,
                distance_km: null,
              },
            ],
          }}
        />
      </main>
    );
  if (params.get("screen") === "review")
    return (
      <div className="mx-auto w-[390px] max-w-full">
        <Review
          photo={null}
          prefill={{
            title: "Kerala meals with fish fry",
            items: demo()[1].meal_items.map((i) =>
              toDraft(
                {
                  ...i,
                  box: null,
                  confidence: 0.8,
                  iron_mg: null,
                  calcium_mg: null,
                  folate_ug: null,
                  b12_ug: null,
                },
                "photo",
              ),
            ),
          }}
          onClose={() => {}}
        />
      </div>
    );
  const Day = params.get("skin") === "raw" ? RawDay : VividDay;
  // ?over=1 shows a day past its budget.
  const goals = params.get("over") ? { ...GOALS, goal_kcal: 1300 } : GOALS;
  return (
    <main className="mx-auto w-[390px] max-w-full px-4 pb-32 pt-5">
      <Day
        selected={today}
        onSelect={() => {}}
        week={week}
        meals={meals}
        goals={goals}
        mealScores={scores}
        loading={params.get("loading") === "1"}
        error={params.get("error") === "1" ? "Couldn't load" : ""}
        overIsBad={false}
        goalLabel="Target"
        burnedKcal={420}
        streak={6}
        suggestedType="dinner"
        insightDays={params.get("empty") ? [] : insightDays}
        avatar={null}
        email="a"
        onOpenMe={() => {}}
        onOpenHistory={() => {}}
        onOpenMeal={() => {}}
        onSnap={() => {}}
        onType={() => {}}
        onAddMeal={() => {}}
        onAskCoach={() => {
          if (params.get("chat"))
            seedCoachConversation([
              { role: "user", content: "What should I eat for dinner?" },
              {
                role: "assistant",
                content:
                  "You have 780 kcal and 50 g of protein left, so a protein-heavy dinner fits your bulk well. Grilled chicken with chapati covers most of the protein gap, or try egg curry with a small portion of rice.",
                suggestions: ["Something vegetarian?", "How's my caffeine today?"],
                foods: [
                  {
                    name: "Grilled chicken with 2 chapati",
                    grams: 320,
                    kcal: 560,
                    protein_g: 48,
                    carbs_g: 46,
                    fat_g: 18,
                    fiber_g: 5,
                    sugar_g: 3,
                    sodium_mg: 700,
                  },
                  {
                    name: "Egg curry with rice",
                    grams: 350,
                    kcal: 520,
                    protein_g: 26,
                    carbs_g: 58,
                    fat_g: 20,
                    fiber_g: 3,
                    sugar_g: 5,
                    sodium_mg: 800,
                  },
                ],
              },
            ]);
          setCoach(true);
        }}
        onPlanMeals={() => {}}
        onLogged={() => {}}
        plannedKey={0}
        extras={previewExtras(meals, params.get("error") === "1")}
      />
      <TabBar tab="today" onTab={() => {}} onCamera={() => {}} />
      {coach && <Coach open onClose={() => setCoach(false)} onLogFood={() => setCoach(false)} />}
    </main>
  );
}

// Sample Apple Health link, streak and "same as yesterday" chips for the preview.
function previewExtras(meals: Meal[], failed: boolean): DayExtras {
  const lunch = meals.filter((m) => m.meal_type === "lunch");
  return {
    healthLinked: true,
    syncHref: "#",
    streakText: "6 day streak. 2 of 2 freezes left this month.",
    freezesUsed: 0,
    onStreak: () => {},
    repeatable: failed ? [] : [{ type: "snack", group: lunch, kcal: 180 }],
    repeating: null,
    onRepeat: () => {},
    onShare: () => {},
    sharing: false,
    onRetry: () => {},
    celebrate: 0,
    sleepMin: 445,
  };
}

// A made-up profile photo for the preview: a soft gradient with a simple face shape.
const DEMO_PHOTO = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6c28b"/><stop offset="1" stop-color="#e07a5f"/></linearGradient></defs><rect width="96" height="96" fill="url(#g)"/><circle cx="48" cy="38" r="16" fill="#5b3a29"/><path d="M18 96c4-20 16-30 30-30s26 10 30 30z" fill="#3d5a80"/></svg>',
)}`;
