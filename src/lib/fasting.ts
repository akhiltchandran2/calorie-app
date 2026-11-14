import { supabase } from "@/lib/supabase";

export type FastingSettings = {
  fasting_enabled: boolean;
  eating_start: string;
  eating_end: string;
  time_zone: string;
};

export async function getFastingSettings(): Promise<FastingSettings | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("fasting_enabled,eating_start,eating_end,time_zone")
    .maybeSingle();
  if (error) throw error;
  if (!data || data.fasting_enabled == null || !data.eating_start || !data.eating_end) return null;
  return {
    fasting_enabled: data.fasting_enabled,
    eating_start: data.eating_start,
    eating_end: data.eating_end,
    time_zone: data.time_zone ?? "Asia/Kolkata",
  };
}

export async function updateFastingSettings(settings: FastingSettings) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Sign in to save fasting settings.");
  const { error } = await supabase.from("profiles").upsert({ id: auth.user.id, ...settings });
  if (error) throw error;
}

function dateAtLocalTime(date: Date, time: string) {
  const [hour, minute] = time.split(":").map(Number);
  const result = new Date(date);
  result.setHours(hour, minute, 0, 0);
  return result;
}

export function fastingState(now: Date, start: string, end: string) {
  const startMinute = Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5));
  const endMinute = Number(end.slice(0, 2)) * 60 + Number(end.slice(3, 5));
  const currentMinute = now.getHours() * 60 + now.getMinutes();
  const crossesMidnight = startMinute > endMinute;
  const eating = crossesMidnight
    ? currentMinute >= startMinute || currentMinute < endMinute
    : currentMinute >= startMinute && currentMinute < endMinute;

  let beginsAt: Date;
  let endsAt: Date;
  if (eating) {
    beginsAt = dateAtLocalTime(now, start);
    endsAt = dateAtLocalTime(now, end);
    if (crossesMidnight && currentMinute < endMinute) beginsAt.setDate(beginsAt.getDate() - 1);
    if (endsAt <= now) endsAt.setDate(endsAt.getDate() + 1);
  } else {
    beginsAt = dateAtLocalTime(now, end);
    endsAt = dateAtLocalTime(now, start);
    if (!crossesMidnight && currentMinute < startMinute) beginsAt.setDate(beginsAt.getDate() - 1);
    if (crossesMidnight || currentMinute >= endMinute) endsAt.setDate(endsAt.getDate() + 1);
  }
  const duration = Math.max(1, endsAt.getTime() - beginsAt.getTime());
  const progress = Math.min(1, Math.max(0, (now.getTime() - beginsAt.getTime()) / duration));
  return {
    phase: eating ? ("eating" as const) : ("fasting" as const),
    endsAt,
    progress,
    hoursFasted: eating ? 0 : Math.max(0, (now.getTime() - beginsAt.getTime()) / 3_600_000),
  };
}
