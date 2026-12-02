// Parsing for Apple Health data sent by an iOS Shortcut. Shortcuts sends
// values in loose shapes ("452 kcal", "45 min", "1:05:00", localised dates),
// so each field accepts numbers or text and anything unreadable becomes null.

export type WorkoutInput = {
  name: string;
  started_at: string; // ISO
  duration_min: number | null;
  kcal: number | null;
  distance_km: number | null;
};
export type HealthPayload = {
  day: string | null; // YYYY-MM-DD, null = today in the user's time zone
  active_kcal: number | null;
  steps: number | null;
  exercise_min: number | null;
  // Minutes asleep last night. 0 means Health returned nothing (phone locked),
  // so it becomes null and never replaces a stored night.
  sleep_min: number | null;
  workouts: WorkoutInput[];
};

const MAX = { kcal: 20000, steps: 200000, minutes: 1440, km: 1000 };

export function num(value: unknown, max = Infinity): number | null {
  let n: number | null = null;
  if (typeof value === "number") n = value;
  else if (typeof value === "string") {
    const match = value.replace(/,(?=\d{3}\b)/g, "").match(/-?\d+(?:[.,]\d+)?/);
    n = match ? Number(match[0].replace(",", ".")) : null;
  }
  return n !== null && Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 10) / 10 : null;
}

// Minutes from "45 min", "1 hr 5 min", "1:05:00", "32:10" or a number of seconds.
export function minutes(value: unknown): number | null {
  if (typeof value === "number") return num(value / 60, MAX.minutes);
  if (typeof value !== "string") return null;
  const text = value.trim().toLowerCase();
  const clock = /^(\d+):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (clock) {
    const [h, m, s] = clock[3] ? [+clock[1], +clock[2], +clock[3]] : [0, +clock[1], +clock[2]];
    return num(h * 60 + m + s / 60, MAX.minutes);
  }
  let total = 0;
  let found = false;
  for (const [, amount, unit] of text.matchAll(
    /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)\b/g,
  )) {
    found = true;
    const n = Number(amount);
    total += unit.startsWith("h") ? n * 60 : unit.startsWith("s") ? n / 60 : n;
  }
  if (found) return num(total, MAX.minutes);
  const plain = num(text);
  return plain === null ? null : num(plain / 60, MAX.minutes); // bare number: seconds
}

export function isoDate(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value)
    .replace(/\s+at\s+/i, " ")
    .replace(/ /g, " ");
  const t = Date.parse(text);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

// Kilometres; text in miles ("3.1 mi") is converted.
function km(value: unknown): number | null {
  const n = num(value, MAX.km);
  return n !== null && typeof value === "string" && /\bmi(les?)?\b/i.test(value)
    ? num(n * 1.609344, MAX.km)
    : n;
}

function day(value: unknown): string | null {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim()) ? value.trim() : null;
}

function pick(o: Record<string, unknown>, ...keys: string[]) {
  for (const k of keys) if (o[k] !== undefined && o[k] !== "") return o[k];
  return undefined;
}

function workout(raw: unknown): WorkoutInput | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const name = String(pick(o, "name", "type", "workout", "activity") ?? "")
    .trim()
    .slice(0, 80);
  const started_at = isoDate(pick(o, "started_at", "start", "start_date", "startDate"));
  if (!name || !started_at) return null;
  const end = isoDate(pick(o, "ended_at", "end", "end_date", "endDate"));
  let duration_min = num(pick(o, "duration_min"), MAX.minutes) ?? minutes(pick(o, "duration"));
  if (duration_min === null && end) {
    const span = (Date.parse(end) - Date.parse(started_at)) / 60000;
    duration_min = num(span, MAX.minutes);
  }
  return {
    name,
    started_at,
    duration_min,
    kcal: num(pick(o, "kcal", "calories", "energy", "active_kcal"), MAX.kcal),
    distance_km: km(pick(o, "distance_km", "distance")),
  };
}

export function parseHealth(body: unknown): HealthPayload {
  const o = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const rawWorkouts = pick(o, "workouts");
  const list = Array.isArray(rawWorkouts) ? rawWorkouts : rawWorkouts ? [rawWorkouts] : [];
  const steps = num(pick(o, "steps"), MAX.steps);
  const sleep = num(pick(o, "sleep_min", "sleep_minutes", "asleep_min"), MAX.minutes);
  return {
    day: day(pick(o, "date", "day")),
    active_kcal: num(pick(o, "active_kcal", "active_energy", "activeEnergy"), MAX.kcal),
    steps: steps === null ? null : Math.round(steps),
    exercise_min: num(pick(o, "exercise_min", "exercise"), MAX.minutes),
    sleep_min: sleep === null || sleep === 0 ? null : sleep,
    workouts: list
      .slice(0, 50)
      .map(workout)
      .filter((w): w is WorkoutInput => w !== null),
  };
}

// Hex SHA-256, used for the sync key (browser and server).
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
