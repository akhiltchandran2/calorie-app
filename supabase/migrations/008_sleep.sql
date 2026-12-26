-- Sleep from Apple Health (Dec 2026). Additive only; safe to re-run.
--
-- The "Sync to Snap & Track" Shortcut can now send last night's sleep. It is kept on
-- the day you woke up, as minutes asleep. A sync that repeats the same night updates
-- that one value instead of adding to it, and the server merges overlapping sleep
-- from two sources (Watch and iPhone) before it gets here.

alter table public.activity_days add column if not exists sleep_min numeric(5,1)
  check (sleep_min is null or (sleep_min >= 0 and sleep_min <= 1080));

-- Same as health_sync, plus p_sleep_min. The six-argument version stays for older
-- Shortcuts and app builds.
create or replace function public.health_sync(
  p_key_hash text,
  p_day date,
  p_active_kcal numeric,
  p_steps integer,
  p_exercise_min numeric,
  p_workouts jsonb,
  p_sleep_min numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_day date;
  v_result jsonb;
begin
  v_result := public.health_sync(p_key_hash, p_day, p_active_kcal, p_steps, p_exercise_min, p_workouts);
  if p_sleep_min is null then
    return v_result;
  end if;

  select k.user_id into v_user from public.health_keys k where k.key_hash = p_key_hash;
  v_day := (v_result->>'day')::date;

  insert into public.activity_days (user_id, day, sleep_min)
  values (v_user, v_day, least(greatest(p_sleep_min, 0), 1080))
  on conflict (user_id, day) do update set
    sleep_min = excluded.sleep_min,
    synced_at = now();

  return v_result || jsonb_build_object('sleep_min', least(greatest(p_sleep_min, 0), 1080));
end;
$$;
revoke all on function public.health_sync(text, date, numeric, integer, numeric, jsonb, numeric) from public;
grant execute on function public.health_sync(text, date, numeric, integer, numeric, jsonb, numeric) to anon, authenticated;
