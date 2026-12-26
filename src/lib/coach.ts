import { getActivity, getDayTotals, getGoals, getMeals, getSavedMeals } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import { rateFood, rateMeal, scoreDayMeals, type Rating } from "@/lib/rating";
import { getPlan } from "@/lib/goalPlan";
import { CAFFEINE_LIMIT_MG, getCaffeine } from "@/lib/caffeine";
import { combineDrinks } from "@/lib/caffeineFood";

export type CoachFood = {
  name: string;
  meal: string;
  grams: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
  rating: Rating;
};
export type CoachContext = Awaited<ReturnType<typeof buildCoachContext>>;

const localDayStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const round = (value: number) => Math.round(value * 10) / 10;

export async function buildCoachContext(today: Date) {
  const startToday = localDayStart(today);
  const tomorrow = new Date(startToday);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const start14 = new Date(startToday);
  start14.setDate(start14.getDate() - 13);

  const start7 = new Date(startToday);
  start7.setDate(start7.getDate() - 6);
  const [goals, meals, days, savedMeals, foodResult, activity, caffeine] = await Promise.all([
    getGoals(),
    getMeals(startToday, tomorrow),
    getDayTotals(start14, tomorrow),
    getSavedMeals(),
    supabase
      .from("meal_items")
      .select("name,grams,kcal,protein_g,meals!inner(eaten_at,meal_type)")
      .gte("meals.eaten_at", start14.toISOString())
      .lt("meals.eaten_at", tomorrow.toISOString()),
    // Today's Apple Health activity, if synced: a gym day changes what to eat.
    getActivity(startToday.toLocaleDateString("en-CA"), startToday, tomorrow).catch(() => null),
    // Caffeine over the last week (none if the caffeine table isn't set up yet).
    getCaffeine(start7, tomorrow).catch(() => []),
  ]);
  if (foodResult.error) throw foodResult.error;

  const totals = meals
    .flatMap((meal) => meal.meal_items)
    .reduce(
      (sum, item) => ({
        kcal: sum.kcal + Number(item.kcal || 0),
        protein_g: sum.protein_g + Number(item.protein_g || 0),
      }),
      { kcal: 0, protein_g: 0 },
    );
  const foods = new Map<string, { name: string; kcal: number; protein_g: number }>();
  for (const item of (foodResult.data ?? []) as unknown as {
    name: string;
    kcal: number;
    protein_g: number;
  }[]) {
    const name = item.name.trim().slice(0, 80);
    if (!name) continue;
    const existing = foods.get(name.toLowerCase()) ?? { name, kcal: 0, protein_g: 0 };
    existing.kcal += Number(item.kcal || 0);
    existing.protein_g += Number(item.protein_g || 0);
    foods.set(name.toLowerCase(), existing);
  }

  // Every food logged today, with its rating, so the coach can talk about each one.
  const goalsForRating = { goal_kcal: goals.goal_kcal, goal_protein_g: goals.goal_protein_g };
  const todayFoods: CoachFood[] = meals
    .slice()
    .sort((a, b) => a.eaten_at.localeCompare(b.eaten_at))
    .flatMap((meal) =>
      meal.meal_items.map((item) => ({
        name: item.name.trim().slice(0, 60),
        meal: meal.meal_type,
        grams: round(Number(item.grams || 0)),
        kcal: round(Number(item.kcal || 0)),
        protein_g: round(Number(item.protein_g || 0)),
        carbs_g: round(Number(item.carbs_g || 0)),
        fat_g: round(Number(item.fat_g || 0)),
        fiber_g: round(Number(item.fiber_g || 0)),
        sugar_g: round(Number(item.sugar_g || 0)),
        sodium_mg: Math.round(Number(item.sodium_mg || 0)),
        rating: rateFood(item, goalsForRating),
      })),
    )
    .filter((food) => food.name)
    .slice(0, 25);

  // Each meal with the same plan score the app shows on its card.
  const scores = scoreDayMeals(meals, goalsForRating, getPlan());
  const todayMeals = meals
    .slice()
    .sort((a, b) => a.eaten_at.localeCompare(b.eaten_at))
    .slice(0, 8)
    .map((meal) => {
      const score = scores.get(meal);
      return {
        meal: meal.meal_type,
        title: (meal.title || meal.meal_items.map((i) => i.name).join(", ")).slice(0, 80),
        kcal: round(meal.meal_items.reduce((n, i) => n + Number(i.kcal || 0), 0)),
        protein_g: round(meal.meal_items.reduce((n, i) => n + Number(i.protein_g || 0), 0)),
        score: score?.score ?? null,
        reasons: score?.reasons.slice(0, 2) ?? [],
      };
    });

  // Drinks added on the Caffeine card plus tea, coffee and the like inside logged meals.
  const weekItems = (
    (foodResult.data ?? []) as unknown as {
      name: string;
      grams: number;
      meals: { eaten_at: string; meal_type: string } | { eaten_at: string; meal_type: string }[];
    }[]
  )
    .map((row) => ({ ...row, meal: Array.isArray(row.meals) ? row.meals[0] : row.meals }))
    .filter((row) => row.meal && new Date(row.meal.eaten_at) >= start7)
    .map((row) => ({
      eaten_at: row.meal!.eaten_at,
      meal_type: row.meal!.meal_type,
      meal_items: [{ name: row.name, grams: Number(row.grams) }],
    }));
  const allCaffeine = combineDrinks(caffeine, weekItems);
  const caffeineToday = allCaffeine.filter((c) => new Date(c.taken_at) >= startToday);
  const caffeineByDay = new Map<string, number>();
  for (const c of allCaffeine) {
    const key = new Date(c.taken_at).toLocaleDateString("en-CA");
    caffeineByDay.set(key, (caffeineByDay.get(key) ?? 0) + c.mg);
  }

  return {
    // The user's local time, so suggestions fit the moment (a light dinner late at night).
    now: {
      time: today.toTimeString().slice(0, 5),
      weekday: today.toLocaleDateString("en-US", { weekday: "long" }),
    },
    caffeine: {
      limit_mg: CAFFEINE_LIMIT_MG,
      today_mg: caffeineToday.reduce((n, c) => n + c.mg, 0),
      today: caffeineToday.slice(-8).map((c) => ({
        drink: `${c.drink}${c.fromMeal ? ` (with ${c.fromMeal.type})` : ""}`.slice(0, 60),
        mg: c.mg,
        time: new Date(c.taken_at).toTimeString().slice(0, 5),
      })),
      last7Days: [...caffeineByDay.entries()].map(([date, mg]) => ({ date, mg })).slice(-7),
    },
    activity: activity
      ? {
          active_kcal: activity.activity?.active_kcal ?? null,
          steps: activity.activity?.steps ?? null,
          sleep_min: activity.activity?.sleep_min ?? null,
          workouts: activity.workouts.slice(0, 4).map((w) => ({
            name: String(w.name ?? "Workout").slice(0, 40),
            minutes: Math.round(Number(w.duration_min || 0)),
            kcal: Math.round(Number(w.kcal || 0)),
          })),
        }
      : null,
    todayMeals,
    todayFoods,
    today: {
      // Lose weight, maintain or bulk up: changes what a good meal is.
      plan: getPlan(),
      // The day so far, scored like the foods: lets the coach rate the day consistently.
      dayScore: rateMeal(
        meals.flatMap((meal) => meal.meal_items),
        goalsForRating,
        "day",
      )?.score,
      goals: { kcal: goals.goal_kcal, protein_g: goals.goal_protein_g },
      consumed: { kcal: round(totals.kcal), protein_g: round(totals.protein_g) },
      remaining: {
        kcal: round(goals.goal_kcal - totals.kcal),
        protein_g: round(goals.goal_protein_g - totals.protein_g),
      },
    },
    last14Days: days.map((day) => ({
      date: day.date,
      meals: day.meals,
      kcal: round(day.kcal),
      protein_g: round(day.protein_g),
    })),
    savedMeals: savedMeals.slice(0, 8).map((meal) => ({
      name: meal.name.slice(0, 60),
      kcal: round(meal.items.reduce((sum, item) => sum + Number(item.kcal || 0), 0)),
      protein_g: round(meal.items.reduce((sum, item) => sum + Number(item.protein_g || 0), 0)),
    })),
    topFoods: [...foods.values()]
      .sort((a, b) => b.kcal - a.kcal)
      .slice(0, 5)
      .map((food) => ({
        name: food.name.slice(0, 60),
        kcal: round(food.kcal),
        protein_g: round(food.protein_g),
      })),
  };
}
