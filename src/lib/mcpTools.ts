// Tools the Claude connector offers (server only). Each runs as the signed-in
// user through a Supabase client bound to their session, so Row Level
// Security limits it to their own data.
import type { SupabaseClient } from "@supabase/supabase-js";
import { combineDrinks } from "@/lib/caffeineFood";
// Type-only: data.ts builds the browser Supabase client.
import type { Goals, Meal } from "@/lib/data";
import { totals } from "@/lib/nutrition";
import { describeMeal } from "@/lib/server";
import { PLAN_LABEL, isPlan, scoreDayMeals, scoreMeal, type Plan } from "@/lib/score";

const MEAL_TYPES = ["breakfast", "lunch", "dinner", "snack"] as const;
type MealType = (typeof MEAL_TYPES)[number];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const TOOLS = [
  {
    name: "get_day",
    title: "Get a day's food",
    description:
      "Meals, calories and macros logged on one day, against the user's daily goals and plan (lose weight, maintain or bulk up), with calories and protein left and a 1-10 score for each meal, plus Apple Health activity if synced and caffeine drinks (estimated mg against a 400 mg daily limit). Defaults to today in the user's time zone.",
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
    name: "get_range",
    title: "Get days in a date range",
    description:
      "Calories, protein and meal counts for each day from start_date to end_date (at most 92 days), with averages over logged days, days over budget and days that hit the protein goal. Use for questions about a month, a trip or any period.",
    inputSchema: {
      type: "object",
      properties: {
        start_date: { type: "string", description: "YYYY-MM-DD, first day." },
        end_date: { type: "string", description: "YYYY-MM-DD, last day. Defaults to today." },
      },
      required: ["start_date"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "list_saved_meals",
    title: "List saved meals",
    description:
      "The user's saved (favourite) meals with their calories and protein, such as 'Usual breakfast', each with the 1-10 score it would get for the user's plan if eaten now, and what's left of today. Use log_saved_meal to log one.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "log_saved_meal",
    title: "Log a saved meal",
    description:
      "Logs one of the user's saved meals exactly as saved, with no AI estimate. Match by name, for example 'my usual breakfast'. Confirm with the user before logging unless they clearly asked you to log it.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "The saved meal's name, or a close part of it." },
        meal_type: {
          type: "string",
          enum: [...MEAL_TYPES],
          description: "Defaults to the saved meal's type.",
        },
        date: { type: "string", description: "YYYY-MM-DD. Defaults to today." },
        time: { type: "string", description: "HH:MM, 24-hour, user's local time. Defaults to now." },
      },
      required: ["name"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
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

// The caller's Supabase access token for each client, so tools can read the user's plan
// from their account metadata (set by the MCP route before a tool runs).
const tokens = new WeakMap<SupabaseClient, string>();
export function rememberToken(db: SupabaseClient, accessToken: string) {
  tokens.set(db, accessToken);
}

async function planOf(db: SupabaseClient): Promise<{ plan: Plan; chosen: boolean }> {
  const token = tokens.get(db);
  if (!token) return { plan: "maintain", chosen: false };
  const { data } = await db.auth.getUser(token);
  const saved = data.user?.user_metadata?.plan;
  return isPlan(saved) ? { plan: saved, chosen: true } : { plan: "maintain", chosen: false };
}

const scoreOut = (score: ReturnType<typeof scoreMeal>) =>
  score ? { score: score.score, label: score.label, reasons: score.reasons } : null;

const WRITE_TOOLS = new Set(["log_meal", "log_saved_meal"]);

export async function callTool(db: SupabaseClient, name: string, args: Record<string, unknown>) {
  try {
    const handler = HANDLERS[name];
    const result = handler ? await handler(db, args) : null;
    if (!result) return { content: [{ type: "text", text: `Unknown tool: ${name}` }], isError: true };
    // A meal was logged (Claude, Command Center or the Siri Shortcut): refresh the public widget feed.
    if (WRITE_TOOLS.has(name)) await (await import("@/lib/widget")).refreshWidget(db);
    return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
  } catch (e) {
    if (!(e instanceof ToolError)) console.error("mcp tool failed", name, e);
    const message =
      e instanceof ToolError ? e.message : "Something went wrong reading Snap & Track. Try again.";
    return { content: [{ type: "text", text: message }], isError: true };
  }
}

// --- Time zone helpers ---------------------------------------------------------

async function profile(db: SupabaseClient) {
  const [{ data, error }, plan] = await Promise.all([
    db.from("profiles").select("goal_kcal,goal_protein_g,goal_carbs_g,goal_fat_g,time_zone").maybeSingle(),
    planOf(db).catch(() => ({ plan: "maintain" as Plan, chosen: false })),
  ]);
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
  return { goals, zone, plan };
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
  return (
    Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second")) -
    Math.floor(at.getTime() / 1000) * 1000
  );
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
    .select(
      "eaten_at,meal_type,title,meal_items(name,grams,kcal,protein_g,carbs_g,fat_g,fiber_g,sugar_g,sodium_mg)",
    )
    .gte("eaten_at", from.toISOString())
    .lt("eaten_at", to.toISOString())
    .order("eaten_at");
  if (error) throw error;
  return (data ?? []) as unknown as (Pick<Meal, "eaten_at" | "meal_type" | "title"> & {
    meal_items: ItemRow[];
  })[];
}

type PlanInfo = Awaited<ReturnType<typeof planOf>>;
const planOut = (plan: PlanInfo) => ({
  plan: plan.plan,
  plan_label: PLAN_LABEL[plan.plan],
  plan_set_by_user: plan.chosen,
});

async function getDay(db: SupabaseClient, args: Record<string, unknown>) {
  const { goals, zone, plan } = await profile(db);
  const day = dayArg(args.date, zone, "date");
  return daySummary(db, day, goals, zone, plan);
}

async function daySummary(db: SupabaseClient, day: string, goals: Goals, zone: string, plan: PlanInfo) {
  const meals = await mealsBetween(db, zoned(day, 0, zone), zoned(addDays(day, 1), 0, zone));
  const sum = totals(meals.flatMap((m) => m.meal_items));
  // The same 1-10 meal score the app shows: the food, the calories left before it and the plan.
  const scores = scoreDayMeals(meals, goals, plan.plan);
  const { data: activity } = await db
    .from("activity_days")
    .select("active_kcal,steps,exercise_min")
    .eq("day", day)
    .maybeSingle();
  // Caffeine drinks logged that day (an error just means none can be read).
  const { data: caffeine } = await db
    .from("caffeine_logs")
    .select("drink,mg,taken_at")
    .gte("taken_at", zoned(day, 0, zone).toISOString())
    .lt("taken_at", zoned(addDays(day, 1), 0, zone).toISOString())
    .order("taken_at");
  // Card drinks plus tea, coffee and the like inside that day's meals, each cup once.
  const drinks = combineDrinks(
    ((caffeine ?? []) as { drink: string; mg: number; taken_at: string }[]).map((d, i) => ({
      id: `log-${i}`,
      ...d,
    })),
    meals,
  );
  return {
    date: day,
    time_zone: zone,
    ...planOut(plan),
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
    remaining_protein_g: r(goals.goal_protein_g - sum.protein_g),
    meals: meals.map((m) => ({
      meal_type: m.meal_type,
      time: localTime(new Date(m.eaten_at), zone),
      title: m.title,
      kcal: r(totals(m.meal_items).kcal),
      protein_g: r(totals(m.meal_items).protein_g),
      meal_score: scoreOut(scores.get(m) ?? null),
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
    caffeine: {
      total_mg: drinks.reduce((n, d) => n + d.mg, 0),
      daily_limit_mg: 400,
      limit_source: "US FDA: up to 400 mg a day for most healthy adults",
      drinks: drinks.map((d) => ({
        drink: d.drink,
        mg: d.mg,
        time: localTime(new Date(d.taken_at), zone),
        source: d.fromMeal ? `logged with ${d.fromMeal.type}` : "caffeine tracker",
      })),
      note: "Caffeine is estimated: drinks added on the caffeine tracker, plus tea, coffee, cola and energy drinks logged inside meals.",
    },
  };
}

async function getWeek(db: SupabaseClient, args: Record<string, unknown>) {
  const { goals, zone, plan } = await profile(db);
  const end = dayArg(args.end_date, zone, "end_date");
  return rangeSummary(db, addDays(end, -6), end, goals, zone, plan);
}

async function getRange(db: SupabaseClient, args: Record<string, unknown>) {
  const { goals, zone, plan } = await profile(db);
  if (!args.start_date) throw new ToolError("start_date is required, like 2026-11-01.");
  const start = dayArg(args.start_date, zone, "start_date");
  const end = dayArg(args.end_date, zone, "end_date");
  if (start > end) throw new ToolError("start_date must be on or before end_date.");
  if (start < addDays(end, -91)) throw new ToolError("Ask for at most 92 days at a time.");
  return rangeSummary(db, start, end, goals, zone, plan);
}

async function rangeSummary(
  db: SupabaseClient,
  start: string,
  end: string,
  goals: Goals,
  zone: string,
  plan: PlanInfo,
) {
  const meals = await mealsBetween(db, zoned(start, 0, zone), zoned(addDays(end, 1), 0, zone));
  const days: { date: string; meals: number; kcal: number; protein_g: number }[] = [];
  for (let day = start; day <= end; day = addDays(day, 1))
    days.push({ date: day, meals: 0, kcal: 0, protein_g: 0 });
  const byDate = new Map(days.map((d) => [d.date, d]));
  for (const meal of meals) {
    const day = byDate.get(localDay(new Date(meal.eaten_at), zone));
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
    ...planOut(plan),
    goal_kcal: goals.goal_kcal,
    goal_protein_g: goals.goal_protein_g,
    days: days.map((d) => ({ ...d, kcal: r(d.kcal), protein_g: r(d.protein_g) })),
    days_logged: logged.length,
    average_kcal: avg("kcal"),
    average_protein_g: avg("protein_g"),
    days_on_budget: logged.filter((d) => d.kcal <= goals.goal_kcal * 1.05).length,
    days_over_budget: logged.filter((d) => d.kcal > goals.goal_kcal * 1.05).length,
    days_protein_goal_met: logged.filter((d) => d.protein_g >= goals.goal_protein_g).length,
  };
}

function guessMealType(minutes: number): MealType {
  const h = Math.floor(minutes / 60);
  if (h < 11) return "breakfast";
  if (h < 16) return "lunch";
  if (h >= 18 && h < 23) return "dinner";
  return "snack";
}

// When and as what a meal is logged, from the optional date/time/meal_type args.
function mealSlot(args: Record<string, unknown>, zone: string, fallbackType?: MealType) {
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
      : (fallbackType ?? guessMealType(minutes));
  return { day, eatenAt, mealType };
}

type SaveItem = Omit<ItemRow, "id"> & {
  iron_mg?: number | null;
  calcium_mg?: number | null;
  folate_ug?: number | null;
  b12_ug?: number | null;
  confidence: number | null;
  source: string;
};

async function saveAndSummarize(
  db: SupabaseClient,
  slot: ReturnType<typeof mealSlot>,
  title: string | null,
  items: SaveItem[],
  goals: Goals,
  zone: string,
  plan: PlanInfo,
) {
  const { error } = await db.rpc("save_meal", {
    p_meal_id: null,
    p_meal: {
      meal_type: slot.mealType,
      eaten_at: slot.eatenAt.toISOString(),
      photo_path: null,
      title,
      note: null,
    },
    p_items: items,
  });
  if (error) throw error;
  const logged = totals(items);
  const day = await daySummary(db, slot.day, goals, zone, plan);
  // Score the new meal against what was eaten before it today.
  const before = { kcal: day.eaten.kcal - logged.kcal, protein_g: day.eaten.protein_g - logged.protein_g };
  const loggedScore = scoreOut(
    scoreMeal(items, {
      goals,
      plan: plan.plan,
      before: { kcal: Math.max(0, before.kcal), protein_g: Math.max(0, before.protein_g) },
    }),
  );
  return {
    logged: {
      meal_type: slot.mealType,
      date: slot.day,
      time: localTime(slot.eatenAt, zone),
      title: title ?? items.map((i) => i.name).join(", "),
      kcal: r(logged.kcal),
      protein_g: r(logged.protein_g),
      meal_score: loggedScore,
      items: items.map((i) => ({
        name: i.name,
        grams: r(Number(i.grams)),
        kcal: r(Number(i.kcal)),
        protein_g: r(Number(i.protein_g)),
      })),
    },
    day_total_kcal: day.eaten.kcal,
    goal_kcal: day.goals.kcal,
    remaining_kcal: day.remaining_kcal,
    remaining_protein_g: day.remaining_protein_g,
    plan: day.plan,
  };
}

async function logMeal(db: SupabaseClient, args: Record<string, unknown>) {
  const description = typeof args.description === "string" ? args.description.trim().slice(0, 500) : "";
  if (!description) throw new ToolError("Say what was eaten, for example '2 idlis and a tea'.");
  const { goals, zone, plan } = await profile(db);
  const slot = mealSlot(args, zone);

  const analysis = await describeMeal([{ text: `Meal description: ${description}` }]);
  if ("response" in analysis) {
    const body = (await analysis.response.json().catch(() => ({}))) as { error?: string };
    throw new ToolError(body.error ?? "Couldn't estimate that meal. Try again.");
  }
  const items = analysis.data.items.filter((i) => i.name.trim());
  if (!analysis.data.is_food || !items.length)
    throw new ToolError("That doesn't sound like food. Nothing was logged.");

  const round1 = (n: number) => Math.round(n * 10) / 10;
  const saved = await saveAndSummarize(
    db,
    slot,
    analysis.data.meal_title.trim().slice(0, 120) || null,
    items.map((i) => ({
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
    goals,
    zone,
    plan,
  );
  return { ...saved, note: "Estimated by AI. The user can adjust portions in the Snap & Track app." };
}

type SavedRow = { id: string; name: string; meal_type: MealType; items: SaveItem[] };

async function savedMeals(db: SupabaseClient) {
  const { data, error } = await db
    .from("saved_meals")
    .select("id,name,meal_type,items")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as SavedRow[];
}

async function listSavedMeals(db: SupabaseClient) {
  const [rows, { goals, zone, plan }] = await Promise.all([savedMeals(db), profile(db)]);
  // Each saved meal scored as if eaten now, against what's already logged today.
  const today = localDay(new Date(), zone);
  const eaten = totals(
    (await mealsBetween(db, zoned(today, 0, zone), zoned(addDays(today, 1), 0, zone))).flatMap(
      (m) => m.meal_items,
    ),
  );
  const before = { kcal: eaten.kcal, protein_g: eaten.protein_g };
  return {
    ...planOut(plan),
    remaining_kcal_today: r(goals.goal_kcal - eaten.kcal),
    remaining_protein_g_today: r(goals.goal_protein_g - eaten.protein_g),
    saved_meals: rows.map((m) => {
      const t = totals(m.items);
      return {
        name: m.name,
        meal_type: m.meal_type,
        kcal: r(t.kcal),
        protein_g: r(t.protein_g),
        meal_score_if_eaten_now: scoreOut(scoreMeal(m.items, { goals, plan: plan.plan, before })),
        items: m.items.map((i) => i.name),
      };
    }),
  };
}

async function logSavedMeal(db: SupabaseClient, args: Record<string, unknown>) {
  const query = typeof args.name === "string" ? args.name.trim().toLowerCase() : "";
  if (!query) throw new ToolError("Say which saved meal to log.");
  const rows = await savedMeals(db);
  const exact = rows.filter((m) => m.name.trim().toLowerCase() === query);
  const partial = rows.filter((m) => {
    const name = m.name.toLowerCase();
    return name.includes(query) || query.includes(name);
  });
  const matches = exact.length ? exact : partial;
  if (!matches.length)
    throw new ToolError(
      rows.length
        ? `No saved meal matches "${args.name}". Saved meals: ${rows.map((m) => m.name).join(", ")}.`
        : "The user has no saved meals yet.",
    );
  if (matches.length > 1)
    throw new ToolError(
      `More than one saved meal matches: ${matches.map((m) => m.name).join(", ")}. Which one?`,
    );
  const meal = matches[0];
  const { goals, zone, plan } = await profile(db);
  return saveAndSummarize(db, mealSlot(args, zone, meal.meal_type), meal.name, meal.items, goals, zone, plan);
}

const HANDLERS: Record<string, (db: SupabaseClient, args: Record<string, unknown>) => Promise<object>> = {
  get_day: getDay,
  get_week: getWeek,
  get_range: getRange,
  list_saved_meals: listSavedMeals,
  log_saved_meal: logSavedMeal,
  log_meal: logMeal,
};
