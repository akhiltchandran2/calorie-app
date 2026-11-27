// Tools the Claude connector offers (server only). Each runs as the signed-in
// user through a Supabase client bound to their session, so Row Level
// Security limits it to their own data.
import type { SupabaseClient } from "@supabase/supabase-js";
// Type-only: data.ts builds the browser Supabase client.
import type { Goals, Meal } from "@/lib/data";
import { totals } from "@/lib/nutrition";
import { describeMeal } from "@/lib/server";

const MEAL_TYPES = ["breakfast", "lunch", "dinner", "snack"] as const;
type MealType = (typeof MEAL_TYPES)[number];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const TOOLS = [
  {
    name: "get_day",
    title: "Get a day's food",
    description:
      "Meals, calories and macros logged on one day, against the user's daily goals, plus Apple Health activity if synced. Defaults to today in the user's time zone.",
    inputSchema: {
      type: "object",
      properties: { date: { type: "string", description: "YYYY-MM-DD. Defaults to today." } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "get_week",
    title: "Get the last 7 days",
    description:
      "Calories, protein and meal counts for the 7 days ending on a date (today by default), with the average over logged days and the daily calorie goal.",
    inputSchema: {
      type: "object",
      properties: { end_date: { type: "string", description: "YYYY-MM-DD. Defaults to today." } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "log_meal",
    title: "Log a meal",
    description:
      "Logs a meal from a plain description such as '2 idlis, sambar and a tea'. Nutrition is estimated by AI. Confirm with the user before logging unless they clearly asked you to log it. Returns the items saved and the day's new total.",
    inputSchema: {
      type: "object",
      properties: {
        description: { type: "string", description: "What was eaten, with amounts when known." },
        meal_type: { type: "string", enum: [...MEAL_TYPES], description: "Defaults from the time of day." },
        date: { type: "string", description: "YYYY-MM-DD. Defaults to today." },
        time: { type: "string", description: "HH:MM, 24-hour, user's local time. Defaults to now." },
      },
      required: ["description"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
];

class ToolError extends Error {}

export async function callTool(db: SupabaseClient, name: string, args: Record<string, unknown>) {
  try {
    const result =
      name === "get_day"
        ? await getDay(db, args)
        : name === "get_week"
          ? await getWeek(db, args)
          : name === "log_meal"
            ? await logMeal(db, args)
            : null;
    if (!result) return { content: [{ type: "text", text: `Unknown tool: ${name}` }], isError: true };
    return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
  } catch (e) {
    if (!(e instanceof ToolError)) console.error("mcp tool failed", name, e);
    const message = e instanceof ToolError ? e.message : "Something went wrong reading Snap & Track. Try again.";
    return { content: [{ type: "text", text: message }], isError: true };
  }
}

// --- Time zone helpers ---------------------------------------------------------

async function profile(db: SupabaseClient) {
  const { data, error } = await db
    .from("profiles")
    .select("goal_kcal,goal_protein_g,goal_carbs_g,goal_fat_g,time_zone")
    .maybeSingle();
  if (error) throw error;
  const zone = validZone(data?.time_zone) ?? "Asia/Kolkata";
  const goals: Goals = data
    ? {
        goal_kcal: data.goal_kcal,
        goal_protein_g: data.goal_protein_g,
        goal_carbs_g: data.goal_carbs_g,
        goal_fat_g: data.goal_fat_g,
      }
    : { goal_kcal: 2000, goal_protein_g: 120, goal_carbs_g: 220, goal_fat_g: 65 }; // data.ts DEFAULT_GOALS
  return { goals, zone };
}

function validZone(zone: unknown) {
  if (typeof zone !== "string" || !zone) return null;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return zone;
  } catch {
    return null;
  }
}

const localDay = (date: Date, zone: string) => date.toLocaleDateString("en-CA", { timeZone: zone });
const localTime = (date: Date, zone: string) =>
  date.toLocaleTimeString("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

// The zone's offset from UTC at an instant, in ms.
function offset(at: Date, zone: string) {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const n = (type: string) => Number(p.find((x) => x.type === type)?.value);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second")) - Math.floor(at.getTime() / 1000) * 1000;
}

// The instant a local wall-clock time happens in the zone.
function zoned(day: string, minutes: number, zone: string) {
  const [y, m, d] = day.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d) + minutes * 60_000;
  return new Date(guess - offset(new Date(guess), zone));
}

function addDays(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function dayArg(value: unknown, zone: string, field: string) {
  if (value === undefined || value === null || value === "") return localDay(new Date(), zone);
  if (typeof value !== "string" || !DATE.test(value) || Number.isNaN(Date.parse(value)))
    throw new ToolError(`${field} must be a date like 2026-11-27.`);
  return value;
}

const r = (n: number) => Math.round(n);

// --- Tools ---------------------------------------------------------------------

type ItemRow = Meal["meal_items"][number];

async function mealsBetween(db: SupabaseClient, from: Date, to: Date) {
  const { data, error } = await db
    .from("meals")
    .select("eaten_at,meal_type,title,meal_items(name,grams,kcal,protein_g,carbs_g,fat_g,fiber_g,sugar_g,sodium_mg)")
    .gte("eaten_at", from.toISOString())
    .lt("eaten_at", to.toISOString())
    .order("eaten_at");
  if (error) throw error;
  return (data ?? []) as unknown as (Pick<Meal, "eaten_at" | "meal_type" | "title"> & { meal_items: ItemRow[] })[];
}

async function getDay(db: SupabaseClient, args: Record<string, unknown>) {
  const { goals, zone } = await profile(db);
  const day = dayArg(args.date, zone, "date");
  return daySummary(db, day, goals, zone);
}

async function daySummary(db: SupabaseClient, day: string, goals: Goals, zone: string) {
  const meals = await mealsBetween(db, zoned(day, 0, zone), zoned(addDays(day, 1), 0, zone));
  const sum = totals(meals.flatMap((m) => m.meal_items));
  const { data: activity } = await db
    .from("activity_days")
    .select("active_kcal,steps,exercise_min")
    .eq("day", day)
    .maybeSingle();
  return {
    date: day,
    time_zone: zone,
    goals: {
      kcal: goals.goal_kcal,
      protein_g: goals.goal_protein_g,
      carbs_g: goals.goal_carbs_g,
      fat_g: goals.goal_fat_g,
    },
    eaten: {
      kcal: r(sum.kcal),
      protein_g: r(sum.protein_g),
      carbs_g: r(sum.carbs_g),
      fat_g: r(sum.fat_g),
      fiber_g: r(sum.fiber_g),
    },
    remaining_kcal: r(goals.goal_kcal - sum.kcal),
    meals: meals.map((m) => ({
      meal_type: m.meal_type,
      time: localTime(new Date(m.eaten_at), zone),
      title: m.title,
      kcal: r(totals(m.meal_items).kcal),
      items: m.meal_items.map((i) => ({
        name: i.name,
        grams: r(Number(i.grams)),
        kcal: r(Number(i.kcal)),
        protein_g: r(Number(i.protein_g)),
      })),
    })),
    activity: activity
      ? { active_kcal: activity.active_kcal, steps: activity.steps, exercise_min: activity.exercise_min }
      : null,
  };
}

async function getWeek(db: SupabaseClient, args: Record<string, unknown>) {
  const { goals, zone } = await profile(db);
  const end = dayArg(args.end_date, zone, "end_date");
  const start = addDays(end, -6);
  const meals = await mealsBetween(db, zoned(start, 0, zone), zoned(addDays(end, 1), 0, zone));
  const days = Array.from({ length: 7 }, (_, i) => ({ date: addDays(start, i), meals: 0, kcal: 0, protein_g: 0 }));
  for (const meal of meals) {
    const day = days.find((d) => d.date === localDay(new Date(meal.eaten_at), zone));
    if (!day) continue;
    const t = totals(meal.meal_items);
    day.meals++;
    day.kcal += t.kcal;
    day.protein_g += t.protein_g;
  }
  const logged = days.filter((d) => d.meals > 0);
  const avg = (k: "kcal" | "protein_g") =>
    logged.length ? r(logged.reduce((n, d) => n + d[k], 0) / logged.length) : null;
  return {
    from: start,
    to: end,
    time_zone: zone,
    goal_kcal: goals.goal_kcal,
    goal_protein_g: goals.goal_protein_g,
    days: days.map((d) => ({ ...d, kcal: r(d.kcal), protein_g: r(d.protein_g) })),
    days_logged: logged.length,
    average_kcal: avg("kcal"),
    average_protein_g: avg("protein_g"),
    days_on_budget: logged.filter((d) => d.kcal <= goals.goal_kcal * 1.05).length,
  };
}

function guessMealType(minutes: number): MealType {
  const h = Math.floor(minutes / 60);
  if (h < 11) return "breakfast";
  if (h < 16) return "lunch";
  if (h >= 18 && h < 23) return "dinner";
  return "snack";
}

async function logMeal(db: SupabaseClient, args: Record<string, unknown>) {
  const description = typeof args.description === "string" ? args.description.trim().slice(0, 500) : "";
  if (!description) throw new ToolError("Say what was eaten, for example '2 idlis and a tea'.");
  const { goals, zone } = await profile(db);
  const now = new Date();
  const day = dayArg(args.date, zone, "date");
  let minutes: number;
  if (args.time !== undefined && args.time !== "") {
    const match = typeof args.time === "string" ? TIME.exec(args.time) : null;
    if (!match) throw new ToolError("time must be like 13:30 (24-hour).");
    minutes = Number(match[1]) * 60 + Number(match[2]);
  } else {
    const [h, m] = localTime(now, zone).split(":").map(Number);
    minutes = day === localDay(now, zone) ? h * 60 + m : 13 * 60;
  }
  const eatenAt = zoned(day, minutes, zone);
  if (eatenAt.getTime() > now.getTime() + 5 * 60_000) throw new ToolError("That time is in the future.");
  const mealType =
    typeof args.meal_type === "string" && (MEAL_TYPES as readonly string[]).includes(args.meal_type)
      ? (args.meal_type as MealType)
      : guessMealType(minutes);

  const analysis = await describeMeal([{ text: `Meal description: ${description}` }]);
  if ("response" in analysis) {
    const body = (await analysis.response.json().catch(() => ({}))) as { error?: string };
    throw new ToolError(body.error ?? "Couldn't estimate that meal. Try again.");
  }
  const items = analysis.data.items.filter((i) => i.name.trim());
  if (!analysis.data.is_food || !items.length)
    throw new ToolError("That doesn't sound like food. Nothing was logged.");

  const round1 = (n: number) => Math.round(n * 10) / 10;
  const { error } = await db.rpc("save_meal", {
    p_meal_id: null,
    p_meal: {
      meal_type: mealType,
      eaten_at: eatenAt.toISOString(),
      photo_path: null,
      title: analysis.data.meal_title.trim().slice(0, 120) || null,
      note: null,
    },
    p_items: items.map((i) => ({
      name: i.name.trim().slice(0, 200),
      grams: round1(i.grams),
      kcal: round1(i.kcal),
      protein_g: round1(i.protein_g),
      carbs_g: round1(i.carbs_g),
      fat_g: round1(i.fat_g),
      fiber_g: round1(i.fiber_g),
      sugar_g: round1(i.sugar_g),
      sodium_mg: round1(i.sodium_mg),
      iron_mg: null,
      calcium_mg: null,
      folate_ug: null,
      b12_ug: null,
      confidence: Math.round(i.confidence * 100) / 100,
      source: "manual",
    })),
  });
  if (error) throw error;

  const logged = totals(items);
  const today = await daySummary(db, day, goals, zone);
  return {
    logged: {
      meal_type: mealType,
      date: day,
      time: localTime(eatenAt, zone),
      title: analysis.data.meal_title,
      kcal: r(logged.kcal),
      protein_g: r(logged.protein_g),
      items: items.map((i) => ({ name: i.name, grams: r(i.grams), kcal: r(i.kcal), protein_g: r(i.protein_g) })),
    },
    day_total_kcal: today.eaten.kcal,
    goal_kcal: today.goals.kcal,
    remaining_kcal: today.remaining_kcal,
    note: "Estimated by AI. The user can adjust portions in the Snap & Track app.",
  };
}
