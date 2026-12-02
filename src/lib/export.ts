import { getAllItemsForExport, getDailyRecordsForExport } from "@/lib/data";

const DAY_COLUMNS = [
  "date",
  "weight_kg",
  "water_ml",
  "active_kcal",
  "steps",
  "exercise_min",
  "sleep_min",
  "workouts",
];
const COLUMNS = [
  "date",
  "time",
  "meal_type",
  "title",
  "note",
  "item",
  "grams",
  "kcal",
  "protein_g",
  "carbs_g",
  "fat_g",
  "fiber_g",
  "sugar_g",
  "sodium_mg",
  "iron_mg",
  "calcium_mg",
  "folate_ug",
  "b12_ug",
  "source",
];

function cell(value: unknown): string {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export async function exportCsv(): Promise<void> {
  const [meals, daily] = await Promise.all([getAllItemsForExport(), getDailyRecordsForExport()]);
  const rows = meals.flatMap((meal) => {
    const date = new Date(meal.eaten_at);
    const dateText = date.toLocaleDateString("en-CA");
    const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return meal.meal_items.map((item) => [
      dateText,
      time,
      meal.meal_type,
      meal.title,
      meal.note,
      item.name,
      item.grams,
      item.kcal,
      item.protein_g,
      item.carbs_g,
      item.fat_g,
      item.fiber_g,
      item.sugar_g,
      item.sodium_mg,
      item.iron_mg,
      item.calcium_mg,
      item.folate_ug,
      item.b12_ug,
      item.source,
    ]);
  });
  const dayRows = daily.map((d) => [
    d.date,
    d.weight_kg,
    d.water_ml,
    d.active_kcal,
    d.steps,
    d.exercise_min,
    d.sleep_min,
    d.workouts.join("; "),
  ]);
  // One file, two tables: meal items first, then one row per day for weight,
  // water and Apple Health activity, separated by a blank line.
  const table = (rows: unknown[][]) => rows.map((row) => row.map(cell).join(",")).join("\r\n");
  const csv = `\uFEFF${table([COLUMNS, ...rows])}${
    dayRows.length ? `\r\n\r\n${table([DAY_COLUMNS, ...dayRows])}` : ""
  }`;
  const filename = `snap-and-track-${new Date().toLocaleDateString("en-CA")}.csv`;
  const file = new File([csv], filename, { type: "text/csv;charset=utf-8" });

  const link = document.createElement("a");
  if (
    !("download" in link) &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] })
  ) {
    await navigator.share({ files: [file], title: filename });
    return;
  }
  const url = URL.createObjectURL(file);
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
