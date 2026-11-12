-- Apple Health sync (Nov 2026). Run once in Supabase Dashboard > SQL Editor,
-- after 003_water.sql. Safe to re-run.
--
-- An iOS Shortcut reads Apple Health and posts to /api/health/sync with a
-- personal sync key. Only the SHA-256 hash of the key is stored.

create table if not exists public.health_keys (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
alter table public.health_keys enable row level security;
drop policy if exists "own health key" on public.health_keys;
create policy "own health key" on public.health_keys
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Daily activity totals from Apple Health.
create table if not exists public.activity_days (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  active_kcal numeric(7,1),
  steps integer,
  exercise_min numeric(6,1),
  synced_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.activity_days enable row level security;
drop policy if exists "own activity" on public.activity_days;
create policy "own activity" on public.activity_days
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Workouts from Apple Health. Re-syncing the same workout updates it.
create table if not exists public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  started_at timestamptz not null,
  duration_min numeric(6,1),
  kcal numeric(7,1),
  distance_km numeric(7,2),
  synced_at timestamptz not null default now(),
  unique (user_id, started_at, name)
);
alter table public.workouts enable row level security;
drop policy if exists "own workouts" on public.workouts;
create policy "own workouts" on public.workouts
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Called by /api/health/sync (anonymous, no user session). The key hash
-- identifies the user; nothing is written for an unknown hash.
-- p_day null means today in the user's time zone.
-- p_workouts: [{name, started_at, duration_min, kcal, distance_km}]
create or replace function public.health_sync(
  p_key_hash text,
  p_day date,
  p_active_kcal numeric,
  p_steps integer,
  p_exercise_min numeric,
  p_workouts jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_day date;
  v_count integer := 0;
begin
  select k.user_id into v_user from public.health_keys k where k.key_hash = p_key_hash;
  if v_user is null then
    raise exception 'Unknown sync key' using errcode = '28000';
  end if;

  select coalesce(p_day, (now() at time zone coalesce(p.time_zone, 'UTC'))::date)
    into v_day
    from public.profiles p where p.id = v_user;
  v_day := coalesce(v_day, p_day, current_date);

  if p_active_kcal is not null or p_steps is not null or p_exercise_min is not null then
    insert into public.activity_days (user_id, day, active_kcal, steps, exercise_min)
    values (v_user, v_day, p_active_kcal, p_steps, p_exercise_min)
    on conflict (user_id, day) do update set
      active_kcal = coalesce(excluded.active_kcal, public.activity_days.active_kcal),
      steps = coalesce(excluded.steps, public.activity_days.steps),
      exercise_min = coalesce(excluded.exercise_min, public.activity_days.exercise_min),
      synced_at = now();
  end if;

  if p_workouts is not null and jsonb_typeof(p_workouts) = 'array' then
    insert into public.workouts (user_id, name, started_at, duration_min, kcal, distance_km)
    -- One row per (start, name): a batch may not update the same row twice.
    select distinct on (w.started_at, left(w.name, 80))
      v_user, left(w.name, 80), w.started_at, w.duration_min, w.kcal, w.distance_km
    from (
      select * from jsonb_to_recordset(p_workouts) as r(
        name text, started_at timestamptz, duration_min numeric, kcal numeric, distance_km numeric
      )
      limit 50
    ) w
    where w.name is not null and length(w.name) > 0 and w.started_at is not null
    order by w.started_at, left(w.name, 80)
    on conflict (user_id, started_at, name) do update set
      duration_min = coalesce(excluded.duration_min, public.workouts.duration_min),
      kcal = coalesce(excluded.kcal, public.workouts.kcal),
      distance_km = coalesce(excluded.distance_km, public.workouts.distance_km),
      synced_at = now();
    get diagnostics v_count = row_count;
  end if;

  return jsonb_build_object('day', v_day, 'workouts', v_count);
end;
$$;
revoke all on function public.health_sync(text, date, numeric, integer, numeric, jsonb) from public;
grant execute on function public.health_sync(text, date, numeric, integer, numeric, jsonb) to anon, authenticated;
