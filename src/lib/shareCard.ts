import { totals } from "@/lib/nutrition";
import type { Goals, Meal } from "@/lib/data";

const TYPES: Meal["meal_type"][] = ["breakfast", "lunch", "dinner", "snack"];
const LABEL: Record<Meal["meal_type"], string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snack: "Snacks",
};
// Same hues as the light-theme --meal-* tokens. The image is always light so
// it reads the same wherever it is posted.
const ACCENT: Record<Meal["meal_type"], string> = {
  breakfast: "#e8930c",
  lunch: "#0f9d84",
  dinner: "#5b5fe0",
  snack: "#d6457f",
};

const W = 1080;
const H = 1350;
const PAD = 88;

function fit(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > max) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

// A 4:5 image of one day's food: totals at the top, then each meal in its own
// accent colour with its foods and calories.
export async function drawDayCard(date: Date, meals: Meal[], goals: Goals): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This device can't draw the image.");
  await document.fonts?.ready;
  const font = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
  const set = (weight: number, size: number, color: string) => {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.fillStyle = color;
  };

  ctx.fillStyle = "#f6f4f2";
  ctx.fillRect(0, 0, W, H);

  const day = totals(meals.flatMap((m) => m.meal_items));
  let y = PAD + 36;
  set(600, 34, "#7a7672");
  ctx.fillText(
    date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }),
    PAD,
    y,
  );

  y += 150;
  set(300, 168, "#141414");
  const kcalText = Math.round(day.kcal).toLocaleString();
  ctx.fillText(kcalText, PAD - 6, y);
  const kcalWidth = ctx.measureText(kcalText).width;
  set(500, 40, "#7a7672");
  ctx.fillText(`/ ${goals.goal_kcal.toLocaleString()} kcal`, PAD + kcalWidth + 18, y);

  y += 70;
  set(600, 32, "#141414");
  const macros = [
    `Protein ${Math.round(day.protein_g)} g`,
    `Carbs ${Math.round(day.carbs_g)} g`,
    `Fat ${Math.round(day.fat_g)} g`,
  ];
  let x = PAD;
  for (const text of macros) {
    const w = ctx.measureText(text).width + 44;
    ctx.fillStyle = "#ebe8e4";
    ctx.beginPath();
    ctx.roundRect(x, y - 38, w, 56, 28);
    ctx.fill();
    ctx.fillStyle = "#141414";
    ctx.fillText(text, x + 22, y);
    x += w + 14;
  }

  y += 70;
  const footerTop = H - PAD - 30;
  const groups = TYPES.map((type) => ({ type, meals: meals.filter((m) => m.meal_type === type) })).filter(
    (g) => g.meals.length,
  );
  for (const group of groups) {
    const items = group.meals.flatMap((m) => m.meal_items);
    const kcal = totals(items).kcal;
    if (y + 110 > footerTop) break;
    y += 64;
    ctx.fillStyle = ACCENT[group.type];
    ctx.beginPath();
    ctx.arc(PAD + 11, y - 12, 11, 0, Math.PI * 2);
    ctx.fill();
    set(700, 38, ACCENT[group.type]);
    ctx.fillText(LABEL[group.type], PAD + 36, y);
    set(600, 34, "#141414");
    const total = `${Math.round(kcal)} kcal`;
    ctx.fillText(total, W - PAD - ctx.measureText(total).width, y);
    for (const [index, item] of items.entries()) {
      if (y + 62 > footerTop) break;
      y += 52;
      const remaining = items.length - index;
      if (y + 104 > footerTop && remaining > 1) {
        set(500, 30, "#7a7672");
        ctx.fillText(`+ ${remaining} more`, PAD + 36, y);
        break;
      }
      set(500, 30, "#7a7672");
      const value = `${Math.round(item.kcal)}`;
      ctx.fillText(value, W - PAD - ctx.measureText(value).width, y);
      set(400, 30, "#3a3734");
      ctx.fillText(fit(ctx, item.name, W - PAD * 2 - 160), PAD + 36, y);
    }
    y += 18;
  }
  if (!groups.length) {
    y += 80;
    set(500, 36, "#7a7672");
    ctx.fillText("Nothing logged yet.", PAD, y);
  }

  set(700, 30, "#f26b1d");
  ctx.fillText("Snap & Track", PAD, H - PAD);

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Couldn't create the image."))),
      "image/png",
    ),
  );
}

// Opens the share sheet with the image, or saves it where sharing files isn't
// supported. Returns "shared", "saved" or "cancelled".
export async function shareDayCard(date: Date, meals: Meal[], goals: Goals) {
  const blob = await drawDayCard(date, meals, goals);
  const file = new File([blob], `snap-track-${date.toLocaleDateString("en-CA")}.png`, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "shared" as const;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled" as const;
      throw error;
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "saved" as const;
}
