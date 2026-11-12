-- Feature update (Nov 2026). Run once in Supabase Dashboard > SQL Editor,
-- after schema.sql. Safe to re-run.

-- 1. Meal title separate from the user's note. Until now the AI title was
--    stored in "note"; move it to "title" once.
alter table public.meals add column if not exists title text;
do $$
begin
  if not exists (select 1 from public.meals where title is not null) then
    update public.meals set title = note, note = null where note is not null;
  end if;
end $$;

-- 2. Saved meals (favourites): a named snapshot of items to log again.
create table if not exists public.saved_meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  meal_type text not null default 'snack'
    check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack')),
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  created_at timestamptz not null default now()
);
alter table public.saved_meals enable row level security;
drop policy if exists "own saved meals" on public.saved_meals;
create policy "own saved meals" on public.saved_meals
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 3. Web push subscriptions and reminder settings.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "own push subscriptions" on public.push_subscriptions;
create policy "own push subscriptions" on public.push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table public.profiles add column if not exists reminders_enabled boolean not null default false;
-- Local times "HH:MM" in the profile's time zone.
alter table public.profiles add column if not exists reminder_times text[] not null default '{}';
alter table public.profiles add column if not exists time_zone text not null default 'Asia/Kolkata';

-- 4. Save a meal and its items in one transaction (create or replace).
--    Runs as the caller, so Row Level Security still applies.
create or replace function public.save_meal(p_meal_id uuid, p_meal jsonb, p_items jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := p_meal_id;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'A meal needs at least one item';
  end if;

  if v_id is null then
    insert into public.meals (meal_type, eaten_at, photo_path, title, note)
    values (
      coalesce(p_meal->>'meal_type', 'snack'),
      coalesce((p_meal->>'eaten_at')::timestamptz, now()),
      p_meal->>'photo_path',
      p_meal->>'title',
      p_meal->>'note'
    )
    returning id into v_id;
  else
    update public.meals set
      meal_type = coalesce(p_meal->>'meal_type', meal_type),
      eaten_at = coalesce((p_meal->>'eaten_at')::timestamptz, eaten_at),
      title = p_meal->>'title',
      note = p_meal->>'note'
    where id = v_id;
    if not found then
      raise exception 'Meal not found';
    end if;
    delete from public.meal_items where meal_id = v_id;
  end if;

  insert into public.meal_items
    (meal_id, name, grams, kcal, protein_g, carbs_g, fat_g, fiber_g, sugar_g, sodium_mg, confidence, source)
  select v_id, i.name, i.grams, i.kcal, i.protein_g, i.carbs_g, i.fat_g, i.fiber_g, i.sugar_g, i.sodium_mg,
         i.confidence, i.source
  from jsonb_to_recordset(p_items) as i(
    name text, grams numeric, kcal numeric, protein_g numeric, carbs_g numeric, fat_g numeric,
    fiber_g numeric, sugar_g numeric, sodium_mg numeric, confidence numeric, source text
  );

  return v_id;
end;
$$;

-- 5. Reminder schedule (optional). Needs the pg_cron and pg_net extensions
--    (Database > Extensions). Replace the two placeholders, then run:
--
-- select cron.schedule('meal-reminders', '*/15 * * * *', $cron$
--   select net.http_get(
--     url := 'https://YOUR-APP.vercel.app/api/cron/reminders',
--     headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET')
--   );
-- $cron$);
