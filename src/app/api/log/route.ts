import { sha256Hex } from "@/lib/health";
import { callTool } from "@/lib/mcpTools";
import { admin, asUser, newSession } from "@/lib/oauth";

export const maxDuration = 60;

// Log a meal by voice, called by the "Log a Meal" iOS Shortcut (Siri):
//   POST /api/log
//   Authorization: Bearer <personal sync key from Me → Apple Health>
//   { "text": "two idlis and a coffee", "meal_type"?: "breakfast" }
// Always answers with a "message" for Siri to read out, errors included.
// The meal is saved through a short-lived session for the key's owner, so
// Row Level Security applies exactly as it does in the app.

const reply = (message: string, status = 200, extra: object = {}) =>
  Response.json({ ok: status === 200, message, ...extra }, { status, headers: { "cache-control": "no-store" } });

export async function POST(req: Request) {
  const key = /^Bearer\s+(\S{20,200})$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!key) return reply("The Shortcut is missing your sync key. Copy one from Me > Connections > Apple Health.", 401);

  let body: { text?: unknown; meal_type?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply("The Shortcut sent something I couldn't read.", 400);
  }
  const text = typeof body.text === "string" ? body.text.trim().slice(0, 500) : "";
  if (!text) return reply("Say what you ate, for example two idlis and a coffee.", 400);

  try {
    return await logFor(key, text, body.meal_type);
  } catch (e) {
    console.error("voice log failed", e);
    return reply("Couldn't log that just now. Try again in a moment.", 500);
  }
}

async function logFor(key: string, text: string, mealType: unknown) {
  const db = admin();
  const { data: owner } = await db
    .from("health_keys")
    .select("user_id")
    .eq("key_hash", await sha256Hex(key))
    .maybeSingle();
  if (!owner) return reply("That sync key isn't valid any more. Copy a new one from Me > Connections > Apple Health.", 401);
  const { data: user } = await db.auth.admin.getUserById(owner.user_id);
  if (!user.user?.email) return reply("Couldn't find your account.", 401);

  const session = await newSession(user.user.email);
  try {
    const result = await callTool(asUser(session.access_token), "log_meal", {
      description: text,
      ...(typeof mealType === "string" ? { meal_type: mealType } : {}),
    });
    if (result.isError || !result.structuredContent) return reply(result.content[0].text, 422);
    const r = result.structuredContent as {
      logged: { meal_type: string; title: string; kcal: number };
      remaining_kcal: number;
    };
    const left =
      r.remaining_kcal >= 0
        ? `${r.remaining_kcal.toLocaleString("en-US")} kcal left today.`
        : `${(-r.remaining_kcal).toLocaleString("en-US")} kcal over today.`;
    return reply(`Logged ${r.logged.meal_type}: ${r.logged.title}, ${r.logged.kcal} kcal. ${left}`, 200, {
      logged: r.logged,
      remaining_kcal: r.remaining_kcal,
    });
  } finally {
    // The session was only for this request.
    await db.auth.admin.signOut(session.access_token, "local").catch(() => {});
  }
}
