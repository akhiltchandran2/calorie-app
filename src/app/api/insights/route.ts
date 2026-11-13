import { z } from "zod";
import { geminiJson, requireUser } from "@/lib/server";

const Input = z.object({
  loggedDays: z.number().int().min(2).max(7),
  averages: z.object({
    kcal: z.number(),
    protein_g: z.number(),
    carbs_g: z.number(),
    fat_g: z.number(),
    fiber_g: z.number().min(0).optional(),
    sodium_mg: z.number().min(0).optional(),
  }),
  goals: z.object({ kcal: z.number(), protein_g: z.number(), carbs_g: z.number(), fat_g: z.number() }),
  proteinGoalDays: z.number().int().min(0).max(7),
  kcalTrendPercent: z.number().min(-1000).max(1000),
});
const Output = z.object({ tip: z.string().min(1).max(600) });
const SYSTEM =
  "Give a practical nutrition tip in 2-3 sentences based only on the supplied weekly aggregate numbers. Be Indian-food aware, suggesting familiar foods or swaps where useful. Avoid medical claims, diagnosis, shame, and extreme restriction.";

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
  if (!parsed.success) return Response.json({ error: "Invalid weekly summary" }, { status: 400 });
  const result = await geminiJson([{ text: JSON.stringify(parsed.data) }], SYSTEM, Output, undefined, req);
  if ("response" in result) return result.response;
  return Response.json(result.data);
}
