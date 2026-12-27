import { createClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { vapidPublicKey } from "@/lib/vapid";
import { pickProteinFood } from "@/lib/proteinIdeas";

type Profile = {
  id: string;
  reminders_enabled: boolean;
  reminder_times: string[];
  time_zone: string;
  fasting_enabled: boolean;
  eating_start: string;
  eating_end: string;
  goal_kcal: number | null;
  goal_protein_g: number | null;
};
type Subscription = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };

type PushEnv = { url: string; key: string; publicKey: string; privateKey: string; subject: string };

function requiredEnv(): PushEnv | null {
  const values = {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.SUPABASE_SECRET_KEY,
    publicKey: vapidPublicKey(),
    privateKey: process.env.VAPID_PRIVATE_KEY,
    subject: process.env.VAPID_SUBJECT,
  };
  return Object.values(values).every(Boolean) ? (values as PushEnv) : null;
}

function localMinutes(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return (
    Number(parts.find((part) => part.type === "hour")?.value ?? 0) * 60 +
    Number(parts.find((part) => part.type === "minute")?.value ?? 0)
  );
}

function matchesWindow(now: number, time: string) {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return false;
  const target = Number(match[1]) * 60 + Number(match[2]);
  return (now - target + 1440) % 1440 < 15;
}

// Today's calories and protein against the goals. `since` is local midnight.
async function dayRecap(db: ReturnType<typeof setupPush>, profile: Profile, since: Date) {
  const { data, error } = await db
    .from("meals")
    .select("meal_items(kcal,protein_g)")
    .eq("user_id", profile.id)
    .gte("eaten_at", since.toISOString());
  if (error) return null;
  const items = ((data ?? []) as { meal_items: { kcal: number; protein_g: number }[] }[]).flatMap(
    (meal) => meal.meal_items,
  );
  if (!items.length)
    return { title: "Today's recap", body: "Nothing logged today. Add what you ate before bed?" };
  const kcal = Math.round(items.reduce((n, item) => n + Number(item.kcal || 0), 0));
  const protein = Math.round(items.reduce((n, item) => n + Number(item.protein_g || 0), 0));
  const goalKcal = Number(profile.goal_kcal || 2000);
  const goalProtein = Number(profile.goal_protein_g || 120);
  const kcalText =
    kcal > goalKcal * 1.05
      ? `${kcal.toLocaleString("en")} kcal, ${(kcal - goalKcal).toLocaleString("en")} over budget`
      : `${kcal.toLocaleString("en")} of ${goalKcal.toLocaleString("en")} kcal`;
  const proteinText =
    protein >= goalProtein ? `protein goal hit (${protein} g)` : `protein ${goalProtein - protein} g short`;
  return { title: "Today's recap", body: `${kcalText} · ${proteinText}.` };
}

// The afternoon protein nudge: what's left of today's protein, and one food that
// fits the calories left. Nothing when the goal is (nearly) met or nothing is
// logged yet, since the meal reminders cover an empty day.
async function proteinNudge(db: ReturnType<typeof setupPush>, profile: Profile, since: Date) {
  const { data, error } = await db
    .from("meals")
    .select("meal_items(kcal,protein_g)")
    .eq("user_id", profile.id)
    .gte("eaten_at", since.toISOString());
  if (error) return undefined;
  const items = ((data ?? []) as { meal_items: { kcal: number; protein_g: number }[] }[]).flatMap(
    (meal) => meal.meal_items,
  );
  if (!items.length) return null;
  const kcal = items.reduce((n, item) => n + Number(item.kcal || 0), 0);
  const protein = items.reduce((n, item) => n + Number(item.protein_g || 0), 0);
  const goalKcal = Number(profile.goal_kcal || 2000);
  const goalProtein = Number(profile.goal_protein_g || 120);
  const proteinLeft = Math.round(goalProtein - protein);
  if (proteinLeft < 10) return null;
  const kcalLeft = Math.round(goalKcal - kcal);
  const { data: savedRows } = await db
    .from("saved_meals")
    .select("name,items")
    .eq("user_id", profile.id)
    .limit(50);
  const saved = ((savedRows ?? []) as { name: string; items: { kcal?: number; protein_g?: number }[] }[]).map(
    (row) => ({
      name: row.name,
      kcal: Math.round((row.items ?? []).reduce((n, i) => n + Number(i.kcal || 0), 0)),
      protein: Math.round((row.items ?? []).reduce((n, i) => n + Number(i.protein_g || 0), 0)),
    }),
  );
  const food = kcalLeft >= 100 ? pickProteinFood(proteinLeft, kcalLeft, saved) : null;
  const where = `${Math.round(protein)} of ${goalProtein} g so far`;
  const body = food
    ? `${where}. ${food.name} adds ${food.protein} g for ${food.kcal} kcal, and fits the ${kcalLeft.toLocaleString("en")} kcal you have left.`
    : kcalLeft < 100
      ? `${where}, and your calories are nearly used up. A lean protein like egg whites keeps it light.`
      : `${where}, with ${kcalLeft.toLocaleString("en")} kcal left.`;
  return { title: `${proteinLeft} g protein to go`, body };
}

function json(body: unknown, status = 200) {
  return Response.json(body, { status });
}

function setupPush(env: NonNullable<ReturnType<typeof requiredEnv>>) {
  webpush.setVapidDetails(env.subject, env.publicKey, env.privateKey);
  return createClient(env.url, env.key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function GET(request: Request) {
  const env = requiredEnv();
  if (!env || !process.env.CRON_SECRET)
    return json(
      { error: "Reminder service is missing required Supabase, VAPID, or cron environment variables." },
      503,
    );
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return json({ error: "Unauthorized." }, 401);
  }
  const db = setupPush(env);
  const { data: profiles, error: profileError } = await db
    .from("profiles")
    .select(
      "id,reminders_enabled,reminder_times,time_zone,fasting_enabled,eating_start,eating_end,goal_kcal,goal_protein_g",
    )
    .or("reminders_enabled.eq.true,fasting_enabled.eq.true");
  if (profileError) return json({ error: profileError.message }, 500);
  const enabled = (profiles ?? []) as Profile[];
  if (!enabled.length) return json({ sent: 0, removed: 0, failed: 0, profiles: 0 });
  const { data: subscriptions, error: subError } = await db
    .from("push_subscriptions")
    .select("id,user_id,endpoint,p256dh,auth")
    .in(
      "user_id",
      enabled.map((profile) => profile.id),
    );
  if (subError) return json({ error: subError.message }, 500);
  const subscriptionsByUser = new Map<string, Subscription[]>();
  for (const subscription of (subscriptions ?? []) as Subscription[]) {
    subscriptionsByUser.set(subscription.user_id, [
      ...(subscriptionsByUser.get(subscription.user_id) ?? []),
      subscription,
    ]);
  }
  const now = new Date();
  const since = new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString();
  let sent = 0;
  let removed = 0;
  let failed = 0;
  for (const profile of enabled) {
    let minutes: number;
    try {
      minutes = localMinutes(now, profile.time_zone);
    } catch {
      continue;
    }
    const messages: { title: string; body: string }[] = [];
    if (profile.reminders_enabled) {
      // Entries 0-2 are meal reminders; entry 3 is the evening recap.
      const dueIndex = (profile.reminder_times ?? [])
        .slice(0, 3)
        .findIndex((time) => matchesWindow(minutes, time));
      if (dueIndex >= 0) {
        const { count, error: mealError } = await db
          .from("meals")
          .select("id", { count: "exact", head: true })
          .eq("user_id", profile.id)
          .gte("eaten_at", since);
        if (mealError) failed++;
        else if ((count ?? 0) === 0) {
          const meal = ["breakfast", "lunch", "dinner"][dueIndex] ?? "meal";
          messages.push({ title: "Meal reminder", body: `Time to log ${meal}?` });
        }
      }
    }
    if (profile.reminders_enabled && matchesWindow(minutes, profile.reminder_times?.[3] ?? "21:00")) {
      const recap = await dayRecap(db, profile, new Date(now.getTime() - minutes * 60000));
      if (recap) messages.push(recap);
      else failed++;
    }
    // reminder_times[4]: the protein nudge, 16:00 unless set, or "off".
    const nudgeAt = profile.reminder_times?.[4] || "16:00";
    if (profile.reminders_enabled && nudgeAt !== "off" && matchesWindow(minutes, nudgeAt)) {
      const nudge = await proteinNudge(db, profile, new Date(now.getTime() - minutes * 60000));
      if (nudge) messages.push(nudge);
      else if (nudge === undefined) failed++;
    }
    if (profile.fasting_enabled) {
      if (matchesWindow(minutes, profile.eating_start))
        messages.push({ title: "Eating window open", body: "Your eating window is open." });
      if (matchesWindow(minutes, profile.eating_end))
        messages.push({ title: "Fasting started", body: "Your fasting window has started." });
    }
    if (!messages.length) continue;
    for (const sub of subscriptionsByUser.get(profile.id) ?? []) {
      try {
        for (const message of messages) {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify({ ...message, url: "/" }),
          );
          sent++;
        }
      } catch (error) {
        const statusCode = (error as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await db.from("push_subscriptions").delete().eq("id", sub.id);
          removed++;
        } else failed++;
      }
    }
  }
  return json({ sent, removed, failed, profiles: enabled.length });
}

export async function POST(request: Request) {
  if (new URL(request.url).searchParams.get("test") !== "1") return json({ error: "Use ?test=1." }, 400);
  const env = requiredEnv();
  if (!env)
    return json(
      { error: "Reminder service is missing required Supabase or VAPID environment variables." },
      503,
    );
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Sign in to send a test reminder." }, 401);
  const db = setupPush(env);
  const { data: auth, error: authError } = await db.auth.getUser(token);
  if (authError || !auth.user) return json({ error: "Your session is invalid or expired." }, 401);
  const { data: subscriptions, error } = await db
    .from("push_subscriptions")
    .select("id,user_id,endpoint,p256dh,auth")
    .eq("user_id", auth.user.id);
  if (error) return json({ error: error.message }, 500);
  if (!subscriptions?.length) return json({ error: "Enable meal reminders on this device first." }, 404);
  let sent = 0;
  let removed = 0;
  let failed = 0;
  for (const sub of subscriptions as Subscription[]) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify({ title: "Test reminder", body: "Meal reminders are working.", url: "/" }),
      );
      sent++;
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await db.from("push_subscriptions").delete().eq("id", sub.id);
        removed++;
      } else failed++;
    }
  }
  return json({ sent, removed, failed });
}
