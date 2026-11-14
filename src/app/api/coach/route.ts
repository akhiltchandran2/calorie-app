import { z } from "zod";
import { geminiJson, requireUser } from "@/lib/server";

const Context = z.object({
  today: z.object({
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
const SYSTEM = `You are a supportive nutrition coach for a user in India. Answer only from the supplied personal log and goals; be clear when the log lacks information. Give concrete Indian food suggestions with rough kcal and protein when relevant. Keep answers to 2-5 sentences. Do not give medical advice or diagnose; for medical questions, suggest speaking with a doctor. Never shame the user. Suggestions should be short useful follow-up questions.`;
const MAX_BODY_BYTES = 12_000;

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
  if (JSON.stringify(context).length > 3_200)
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
