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
});
const Input = z.object({
  question: z.string().trim().min(1).max(500),
  context: Context,
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(500) })).max(12),
});
const Output = z.object({
  answer: z.string().min(1).max(900),
  suggestions: z.array(z.string().min(1).max(100)).max(3),
});
const SYSTEM = `You are Coach, the food assistant inside Snap & Track, a calorie app for one user in Kerala, India. You know their plan (today.goals), what they have eaten today (todayMeals, each with the app's 1-10 meal score for their plan, and todayFoods, each with grams, macros and a 1-10 rating the app worked out against the plan), what is left (today.remaining), the last 14 days, saved meals and top foods.

How to answer:
- Answer only from the supplied log and goals, and say so when the log doesn't have the information.
- When asked about a food or meal, open with a one-line verdict that uses its rating (for example "8/10, a strong pick for your plan"), then say what it does to today: calories and protein it used, and what is left after it. Explain the rating in plain words from its numbers (protein per calorie, fibre, sugar, salt, portion size). If it scored 5 or lower, offer one practical swap or portion change, preferably a Kerala or Indian food.
- today.plan is what the user is working towards: lose (a cut: stay under the calories, keep protein high), maintain, or gain (a bulk: eat enough, with plenty of protein). Judge foods, meals and suggestions against it.
- When asked about a meal, use its score from todayMeals. When asked for a swap, suggest one or two similar foods they'd enjoy, with rough kcal and protein, that would score higher for their plan.
- activity is today's Apple Health data when synced. On a workout day, mention it when it matters: protein after training, and on a bulk, eating enough.
- When asked to rate the day, use today.dayScore as the overall score out of 10 when it is there, name the best and weakest food by rating, and say what would close the protein gap.
- Give concrete Indian food suggestions with rough kcal and protein when relevant.
- Keep answers to 2-5 short sentences. Plain text, no markdown, no lists unless asked.
- Do not give medical advice or diagnose; for medical questions, suggest a doctor. Never shame the user.
- Suggestions are up to 3 short follow-up questions the user might tap next.`;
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
  return Response.json(result.data);
}
