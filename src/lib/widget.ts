import type { SupabaseClient } from "@supabase/supabase-js";
import { callTool } from "@/lib/mcpTools";

// Public, read-only widget feed (GET /api/widget). After a meal is logged, changed or deleted,
// or the goals change, a plain JSON summary is saved to Cloudflare Workers KV, and the GET serves
// that saved copy. Only the app can write: the Cloudflare API token is a server-side secret.
// Totals only: no meal names, foods, drinks, photos, notes, weight or Apple Health data.

export interface WidgetFeed {
  date: string;
  month: string;
  kcal: number;
  goalKcal: number;
  remainingKcal: number;
  proteinG: number;
  goalProteinG: number;
  carbsG: number;
  goalCarbsG: number;
  fatG: number;
  goalFatG: number;
  dailyAverageKcal: number | null;
  lastMonthAverageKcal: number | null;
  daily: number[];
  lastMonthDaily: number[];
  // Today's caffeine, meal drinks included, and the daily limit the app uses.
  caffeineMg: number;
  caffeineLimitMg: number;
  updatedAt: string;
}

const KEY = "snap-track-widget.json"; // its own key, so it can share a namespace with other feeds

export const WIDGET_CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "*",
  "access-control-max-age": "86400",
};

type Day = {
  date: string;
  time_zone: string;
  goals: { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
  eaten: { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
  remaining_kcal: number;
  caffeine?: { total_mg: number; daily_limit_mg: number };
};
type Range = { days: { date: string; kcal: number }[]; average_kcal: number | null };

async function tool<T>(db: SupabaseClient, name: string, args: Record<string, unknown>): Promise<T> {
  const result = await callTool(db, name, args);
  if (result.isError || !result.structuredContent) throw new Error(result.content[0].text);
  return result.structuredContent as T;
}

function addDays(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Builds the feed for the user behind `db` (Row Level Security applies). Only the fields below are copied. */
export async function buildWidget(db: SupabaseClient): Promise<WidgetFeed> {
  const day = await tool<Day>(db, "get_day", {});
  const monthStart = `${day.date.slice(0, 8)}01`;
  const lastStart = `${addDays(monthStart, -1).slice(0, 8)}01`;
  const [month, last] = await Promise.all([
    tool<Range>(db, "get_range", { start_date: monthStart, end_date: day.date }),
    tool<Range>(db, "get_range", { start_date: lastStart, end_date: addDays(monthStart, -1) }),
  ]);
  return {
    date: day.date,
    month: day.date.slice(0, 7),
    kcal: day.eaten.kcal,
    goalKcal: day.goals.kcal,
    remainingKcal: day.remaining_kcal,
    proteinG: day.eaten.protein_g,
    goalProteinG: day.goals.protein_g,
    carbsG: day.eaten.carbs_g,
    goalCarbsG: day.goals.carbs_g,
    fatG: day.eaten.fat_g,
    goalFatG: day.goals.fat_g,
    dailyAverageKcal: month.average_kcal,
    lastMonthAverageKcal: last.average_kcal,
    daily: month.days.map((d) => d.kcal),
    lastMonthDaily: last.days.map((d) => d.kcal),
    caffeineMg: day.caffeine?.total_mg ?? 0,
    caffeineLimitMg: day.caffeine?.daily_limit_mg ?? 400,
    updatedAt: new Date().toISOString(),
  };
}

function kv() {
  const account = process.env.CF_ACCOUNT_ID?.trim();
  const namespace = process.env.CF_KV_NAMESPACE_ID?.trim();
  const token = process.env.CF_API_TOKEN?.trim();
  if (!account || !namespace || !token) return null;
  return {
    url:
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/storage/kv/namespaces/` +
      `${encodeURIComponent(namespace)}/values/${KEY}`,
    headers: { authorization: `Bearer ${token}` },
  };
}

export const widgetConfigured = () => kv() !== null;

/** Builds and saves the feed. Logs and returns false on any failure; never throws. */
export async function refreshWidget(db: SupabaseClient): Promise<boolean> {
  const c = kv();
  if (!c) return false;
  try {
    const feed = await buildWidget(db);
    const res = await fetch(c.url, {
      method: "PUT",
      headers: { ...c.headers, "content-type": "application/json" },
      body: JSON.stringify(feed),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) console.error("widget save failed", res.status);
    return res.ok;
  } catch (e) {
    console.error("widget save failed", e);
    return false;
  }
}

/** The saved feed as JSON text, or null when nothing is saved yet. Throws when Cloudflare can't be read. */
export async function loadWidget(): Promise<string | null> {
  const c = kv();
  if (!c) throw new Error("Widget feed is not configured");
  const res = await fetch(c.url, {
    headers: c.headers,
    signal: AbortSignal.timeout(5000),
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Cloudflare KV read failed (${res.status})`);
  return await res.text();
}
