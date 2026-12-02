import { createClient } from "@supabase/supabase-js";
import { parseHealth, sha256Hex } from "@/lib/health";

// Apple Health sync, called by the user's iOS Shortcut:
//   POST /api/health/sync
//   Authorization: Bearer <personal sync key from the Me screen>
//   { "active_kcal": 452, "steps": 8123, "exercise_min": 34, "sleep_min": 412,
//     "workouts": [{ "name": "Running", "start": "...", "end": "...", "kcal": 310 }] }
// The key is hashed here; the database function looks the user up by hash.

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function POST(req: Request) {
  const key = /^Bearer\s+(\S{20,200})$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!key) return json({ error: "Missing sync key. Add it to the Shortcut's Authorization header." }, 401);

  const text = await req.text();
  if (text.length > 100_000) return json({ error: "Too much data in one sync." }, 413);
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    return json({ error: "Body must be JSON." }, 400);
  }
  const data = parseHealth(body);

  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data: result, error } = await db.rpc("health_sync", {
    p_key_hash: await sha256Hex(key),
    p_day: data.day,
    p_active_kcal: data.active_kcal,
    p_steps: data.steps,
    p_exercise_min: data.exercise_min,
    p_workouts: data.workouts,
    p_sleep_min: data.sleep_min,
  });
  if (error) {
    if (error.code === "28000") return json({ error: "Unknown sync key. Copy a new one from the app." }, 401);
    console.error("health sync failed", error.code, error.message);
    return json({ error: "Couldn't save your Health data." }, 500);
  }
  return json({
    ok: true,
    ...(result as object),
    active_kcal: data.active_kcal,
    steps: data.steps,
    exercise_min: data.exercise_min,
    sleep_min: data.sleep_min,
  });
}
