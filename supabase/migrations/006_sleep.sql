-- Sleep minutes from Apple Health (Dec 2026). Run once in Supabase Dashboard >
-- SQL Editor, after 005_plans_micros_share.sql, and BEFORE deploying the app
-- code that sends or reads sleep_min. Safe to re-run.
--
-- The iOS Shortcut sums last night's Sleep Analysis samples (asleep stages
-- only) and posts them as sleep_min. The night is stored on the day the
-- Shortcut runs, which is the day you woke up.

alter table public.activity_days
  add column if not exists sleep_min numeric(6,1)
  check (sleep_min is null or (sleep_min > 0 and sleep_min <= 1440));

-- Replaces the 6-argument health_sync from 004_health.sql. The old signature
-- is dropped so PostgREST has only one function to resolve. p_sleep_min has a
-- default, so the current /api/health/sync code keeps working until the new
-- code is deployed.
drop function if exists public.health_sync(text, date, numeric, integer, numeric, jsonb);

create or replace function public.health_sync(
  p_key_hash text,
  p_day date,
  p_active_kcal numeric,
  p_steps integer,
  p_exercise_min numeric,
  p_workouts jsonb,
  p_sleep_min numeric default null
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
  -- Health reads come back empty when the iPhone is locked (for example a
  -- run from CarPlay), and the Shortcut's Sum turns that into 0. Zero or
  -- out-of-range sleep is treated as "no reading", so it never replaces a
  -- night already stored.
  v_sleep numeric := case when p_sleep_min > 0 and p_sleep_min <= 1440 then p_sleep_min end;
begin
  select k.user_id into v_user from public.health_keys k where k.key_hash = p_key_hash;
  if v_user is null then
    raise exception 'Unknown sync key' using errcode = '28000';
  end if;

  select coalesce(p_day, (now() at time zone coalesce(p.time_zone, 'UTC'))::date)
    into v_day
    from public.profiles p where p.id = v_user;
  v_day := coalesce(v_day, p_day, current_date);

  if p_active_kcal is not null or p_steps is not null or p_exercise_min is not null or v_sleep is not null then
    insert into public.activity_days (user_id, day, active_kcal, steps, exercise_min, sleep_min)
    values (v_user, v_day, p_active_kcal, p_steps, p_exercise_min, v_sleep)
    on conflict (user_id, day) do update set
      active_kcal = coalesce(excluded.active_kcal, public.activity_days.active_kcal),
      steps = coalesce(excluded.steps, public.activity_days.steps),
      exercise_min = coalesce(excluded.exercise_min, public.activity_days.exercise_min),
      sleep_min = coalesce(excluded.sleep_min, public.activity_days.sleep_min),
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

  return jsonb_build_object('day', v_day, 'workouts', v_count, 'sleep_saved', v_sleep is not null);
end;
$$;
revoke all on function public.health_sync(text, date, numeric, integer, numeric, jsonb, numeric) from public;
grant execute on function public.health_sync(text, date, numeric, integer, numeric, jsonb, numeric) to anon, authenticated;
