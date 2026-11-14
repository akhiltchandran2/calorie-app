import { z } from "zod";
import { geminiJson, requireUser } from "@/lib/server";

const Input = z.object({
  days: z.number().int().min(1).max(7),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  goals: z.object({ kcal: z.number(), protein_g: z.number(), carbs_g: z.number(), fat_g: z.number() }),
  saved: z.array(z.object({ name: z.string().max(120), kcal: z.number(), protein_g: z.number() })).max(30),
  preferences: z.string().max(200).optional(),
});
const Output = z.object({
  days: z.array(
    z.object({
      day: z.string(),
      meals: z.array(
        z.object({
          meal_type: z.enum(["breakfast", "lunch", "dinner", "snack"]),
          title: z.string().min(1).max(120),
          items: z
            .array(
              z.object({
                name: z.string(),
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
            .min(1),
        }),
      ),
    }),
  ),
  grocery: z.array(z.object({ name: z.string(), quantity: z.string(), aisle: z.string() })),
});
const SYSTEM = `Create a practical meal plan for the supplied dates. Use Kerala and South Indian home cooking. Reuse saved meals when they fit. Aim for each day's kcal within 10% of the goal and meet the protein goal where practical. Use simple repeated ingredients to keep shopping short. Grocery quantities must cover the whole plan. Nutrition values are estimates, not medical advice. Return only the requested JSON. Each meal item must include realistic edible grams and all listed nutrition values.`;

export async function POST(req: Request) {
  const denied = await requireUser(req);
  if (denied) return denied;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = Input.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Invalid plan request" }, { status: 400 });
  const result = await geminiJson([{ text: JSON.stringify(parsed.data) }], SYSTEM, Output, undefined, req);
  if ("response" in result) return result.response;
  return Response.json(result.data);
}
