import { getAllItemsForExport } from "@/lib/data";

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
  "source",
];

function cell(value: unknown): string {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export async function exportCsv(): Promise<void> {
  const meals = await getAllItemsForExport();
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
      item.source,
    ]);
  });
  const csv = `\uFEFF${[COLUMNS, ...rows].map((row) => row.map(cell).join(",")).join("\r\n")}`;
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
