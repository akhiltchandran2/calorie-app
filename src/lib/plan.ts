import { saveMeal, type ItemInput, type Meal } from "@/lib/data";
import { supabase } from "@/lib/supabase";

export type PlannedMeal = {
  id: string;
  day: string;
  meal_type: Meal["meal_type"];
  title: string;
  items: ItemInput[];
};
export type GroceryItem = {
  id: string;
  name: string;
  quantity: string | null;
  aisle: string | null;
  checked: boolean;
};

export async function getPlanned(day: string): Promise<PlannedMeal[]> {
  const { data, error } = await supabase
    .from("planned_meals")
    .select("id,day,meal_type,title,items")
    .eq("day", day)
    .order("created_at");
  if (error) throw error;
  return (data ?? []) as unknown as PlannedMeal[];
}
export async function getPlannedRange(from: string, to: string): Promise<PlannedMeal[]> {
  const { data, error } = await supabase
    .from("planned_meals")
    .select("id,day,meal_type,title,items")
    .gte("day", from)
    .lte("day", to)
    .order("day")
    .order("created_at");
  if (error) throw error;
  return (data ?? []) as unknown as PlannedMeal[];
}
export async function addPlanned(
  day: string,
  meal_type: Meal["meal_type"],
  title: string,
  items: ItemInput[],
) {
  if (!items.length) throw new Error("A planned meal needs at least one item.");
  const { error } = await supabase
    .from("planned_meals")
    .insert({ day, meal_type, title: title.slice(0, 120), items });
  if (error) throw error;
}
export async function deletePlanned(id: string) {
  const { error } = await supabase.from("planned_meals").delete().eq("id", id);
  if (error) throw error;
}
export async function logPlanned(p: PlannedMeal) {
  await saveMeal(null, {
    meal_type: p.meal_type,
    eaten_at: new Date().toISOString(),
    title: p.title,
    note: null,
    items: p.items,
  });
  await deletePlanned(p.id);
  return p.items.reduce((total, item) => total + Number(item.kcal || 0), 0);
}
export async function getGrocery(): Promise<GroceryItem[]> {
  const { data, error } = await supabase
    .from("grocery_items")
    .select("id,name,quantity,aisle,checked")
    .order("aisle")
    .order("created_at");
  if (error) throw error;
  return (data ?? []) as GroceryItem[];
}
export async function addGrocery(items: { name: string; quantity?: string | null; aisle?: string | null }[]) {
  if (!items.length) return;
  const { error } = await supabase.from("grocery_items").insert(
    items.map((item) => ({
      name: item.name.trim().slice(0, 120),
      quantity: item.quantity?.slice(0, 60) ?? null,
      aisle: item.aisle?.slice(0, 40) ?? null,
    })),
  );
  if (error) throw error;
}
export async function toggleGrocery(id: string, checked: boolean) {
  const { error } = await supabase.from("grocery_items").update({ checked }).eq("id", id);
  if (error) throw error;
}
export async function clearCheckedGrocery() {
  const { error } = await supabase.from("grocery_items").delete().eq("checked", true);
  if (error) throw error;
}
export async function replaceWeekPlan(days: string[], plans: Omit<PlannedMeal, "id">[]) {
  if (!days.length) return;
  const { error: deleteError } = await supabase
    .from("planned_meals")
    .delete()
    .gte("day", days[0])
    .lte("day", days[days.length - 1]);
  if (deleteError) throw deleteError;
  if (!plans.length) return;
  const { error } = await supabase.from("planned_meals").insert(plans);
  if (error) throw error;
}
