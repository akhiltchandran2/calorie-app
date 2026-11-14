import { getDayTotals, getGoals, getMeals, getSavedMeals } from "@/lib/data";
import { supabase } from "@/lib/supabase";

const localDayStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const round = (value: number) => Math.round(value * 10) / 10;

export async function buildCoachContext(today: Date) {
  const startToday = localDayStart(today);
  const tomorrow = new Date(startToday);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const start14 = new Date(startToday);
  start14.setDate(start14.getDate() - 13);

  const [goals, meals, days, savedMeals, foodResult] = await Promise.all([
    getGoals(),
    getMeals(startToday, tomorrow),
    getDayTotals(start14, tomorrow),
    getSavedMeals(),
    supabase
      .from("meal_items")
      .select("name,kcal,protein_g,meals!inner(eaten_at)")
      .gte("meals.eaten_at", start14.toISOString())
      .lt("meals.eaten_at", tomorrow.toISOString()),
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

  return {
    today: {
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
