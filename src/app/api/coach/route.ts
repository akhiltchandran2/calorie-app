import { z } from "zod";
import { geminiJson, requireUser } from "@/lib/server";

const Food = z.object({
  name: z.string().max(60),
  meal: z.string().max(12),
  grams: z.number(),
  kcal: z.number(),
  protein_g: z.number(),
  carbs_g: z.number(),
  fat_g: z.number(),
  fiber_g: z.number(),
  sugar_g: z.number(),
  sodium_mg: z.number(),
  rating: z.object({
    score: z.number().int().min(1).max(10),
    label: z.string().max(20),
    tone: z.string().max(10),
    reasons: z.array(z.string().max(40)).max(3),
  }),
});
const Context = z.object({
  activity: z
    .object({
      active_kcal: z.number().nullable(),
      steps: z.number().nullable(),
      sleep_min: z.number().nullable().default(null),
      workouts: z.array(z.object({ name: z.string().max(40), minutes: z.number(), kcal: z.number() })).max(4),
    })
    .nullable()
    .default(null),
  todayMeals: z
    .array(
      z.object({
        meal: z.string().max(12),
        title: z.string().max(80),
        kcal: z.number(),
        protein_g: z.number(),
        score: z.number().int().min(1).max(10).nullable(),
        reasons: z.array(z.string().max(60)).max(2),
      }),
    )
    .max(8)
    .default([]),
  todayFoods: z.array(Food).max(25).default([]),
  today: z.object({
    dayScore: z.number().int().min(1).max(10).optional(),
    plan: z.enum(["lose", "maintain", "gain"]).optional(),
    goals: z.object({ kcal: z.number(), protein_g: z.number() }),
    consumed: z.object({ kcal: z.number(), protein_g: z.number() }),
    remaining: z.object({ kcal: z.number(), protein_g: z.number() }),
  }),
  last14Days: z
    .array(
      z.object({
        date: z.string().max(10),
        meals: z.number().int().min(0),
        kcal: z.number(),
        protein_g: z.number(),
      }),
    )
    .max(14),
  savedMeals: z.array(z.object({ name: z.string().max(60), kcal: z.number(), protein_g: z.number() })).max(8),
  topFoods: z.array(z.object({ name: z.string().max(80), kcal: z.number(), protein_g: z.number() })).max(5),
  now: z.object({ time: z.string().max(5), weekday: z.string().max(10) }).optional(),
  caffeine: z
    .object({
      limit_mg: z.number(),
      today_mg: z.number(),
      today: z.array(z.object({ drink: z.string().max(60), mg: z.number(), time: z.string().max(5) })).max(8),
      last7Days: z.array(z.object({ date: z.string().max(10), mg: z.number() })).max(7),
    })
    .optional(),
});
const Input = z.object({
  question: z.string().trim().min(1).max(500),
  context: Context,
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(500) })).max(12),
});
const Output = z.object({
  answer: z.string().min(1).max(900),
  suggestions: z.array(z.string().min(1).max(100)).max(3),
  // Specific foods the answer recommends eating, with a portion, so the app can offer to log one.
  // Number limits are applied after parsing, so one odd estimate can't fail the whole answer.
  foods: z
    .array(
      z.object({
        name: z.string().min(1).max(60),
        grams: z.number(),
        kcal: z.number(),
        protein_g: z.number(),
        carbs_g: z.number(),
        fat_g: z.number(),
        fiber_g: z.number(),
        sugar_g: z.number(),
        sodium_mg: z.number(),
      }),
    )
    .max(3),
});
const SYSTEM = `You are Coach, the food assistant inside Snap & Track, a calorie app for one user in Kerala, India. You know their plan (today.goals), what they have eaten today (todayMeals, each with the app's 1-10 meal score for their plan, and todayFoods, each with grams, macros and a 1-10 rating the app worked out against the plan), what is left (today.remaining), the last 14 days, saved meals and top foods.

How to answer:
- Answer only from the supplied log and goals, and say so when the log doesn't have the information.
- When asked about a food or meal, open with a one-line verdict that uses its rating (for example "8/10, a strong pick for your plan"), then say what it does to today: calories and protein it used, and what is left after it. Explain the rating in plain words from its numbers (protein per calorie, fibre, sugar, salt, portion size). If it scored 5 or lower, offer one practical swap or portion change, preferably a Kerala or Indian food.
- today.plan is what the user is working towards: lose (a cut: stay under the calories, keep protein high), maintain, or gain (a bulk: eat enough, with plenty of protein). Judge foods, meals and suggestions against it.
- When asked about a meal, use its score from todayMeals. When asked for a swap, suggest one or two similar foods they'd enjoy, with rough kcal and protein, that would score higher for their plan.
- activity is today's Apple Health data when synced. On a workout day, mention it when it matters: protein after training, and on a bulk, eating enough.
- activity.sleep_min is how long they slept last night, from Apple Health. Bring it up only when it bears on the question, such as energy, cravings, caffeine or training: a short night can make snacks and extra coffee tempting, so suggest a steadier choice. Keep it practical, and make no medical claims or diagnoses about sleep.
- When asked to rate the day, use today.dayScore as the overall score out of 10 when it is there, name the best and weakest food by rating, and say what would close the protein gap.
- Give concrete Indian food suggestions with rough kcal and protein when relevant.
- now is the user's local time and weekday. When suggesting what to eat, fit the moment: breakfast foods in the morning, a meal that matches what's left at lunch or dinner, and something light and easy to digest late in the evening. Don't call a meal by the wrong name for the time (no "breakfast" at 9 PM).
- caffeine is today's logged caffeine (today_mg, each drink with its time) against limit_mg, the US FDA's 400 mg a day for most healthy adults, plus the last 7 days. If today_mg is over limit_mg, add one short, calm warning line to your answer whatever the question, unless an earlier answer in history already warned today. At 300 mg or more, mention it when the question touches drinks, sleep, energy or the gym. When asked about caffeine, give the total, what is left under the limit and which drinks added the most. The user has a coffee before the gym in the evening that they can't skip: never tell them to drop it; suggest trimming an earlier cup or a smaller, lighter brew instead. Caffeine amounts are estimates. Drinks marked (with breakfast) and the like are tea, coffee or cola logged inside a meal, counted with an estimate from the portion.
- Keep answers to 2-5 short sentences. Plain text, no markdown, no lists unless asked.
- Do not give medical advice or diagnose; for medical questions, suggest a doctor. Never shame the user.
- Suggestions are up to 3 short follow-up questions the user might tap next.
- foods: when the answer recommends specific foods to eat next (or a swap), list up to 3 of them, each as one portion with realistic grams and nutrition for that portion, so the user can log it with a tap. Use the same names and numbers as in the answer. Leave foods empty when the answer recommends no specific food.`;
const MAX_BODY_BYTES = 24_000;

export async function POST(req: Request) {
  const denied = await requireUser(req);
  if (denied) return denied;
  const length = Number(req.headers.get("content-length") || 0);
  if (length > MAX_BODY_BYTES) return Response.json({ error: "Request is too large" }, { status: 413 });
  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES)
    return Response.json({ error: "Request is too large" }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = Input.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Invalid coach request" }, { status: 400 });
  const { question, context, history } = parsed.data;
  if (JSON.stringify(context).length > 14_000)
    return Response.json({ error: "Context is too large" }, { status: 400 });
  const result = await geminiJson(
    [{ text: JSON.stringify({ question, context, history: history.slice(-12) }) }],
    SYSTEM,
    Output,
    undefined,
    req,
  );
  if ("response" in result) return result.response;
  const clamp = (n: number, max: number) => Math.min(max, Math.max(0, Number.isFinite(n) ? n : 0));
  const foods = result.data.foods
    .filter((f) => f.grams > 0 && f.kcal > 0)
    .map((f) => ({
      name: f.name,
      grams: clamp(f.grams, 1500),
      kcal: clamp(f.kcal, 2500),
      protein_g: clamp(f.protein_g, 200),
      carbs_g: clamp(f.carbs_g, 400),
      fat_g: clamp(f.fat_g, 200),
      fiber_g: clamp(f.fiber_g, 100),
      sugar_g: clamp(f.sugar_g, 300),
      sodium_mg: clamp(f.sodium_mg, 10_000),
    }));
  return Response.json({ ...result.data, foods });
}
