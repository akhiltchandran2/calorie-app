-- Planner, grocery list, fasting window, micronutrients and share links
-- (Nov 2026). Run once in Supabase Dashboard > SQL Editor, after
-- 004_health.sql. Safe to re-run.

-- 1. Micronutrients per item. Null means unknown: only food-database and
--    barcode matches fill these, never photo estimates.
alter table public.meal_items add column if not exists iron_mg numeric(7,2);
alter table public.meal_items add column if not exists calcium_mg numeric(7,1);
alter table public.meal_items add column if not exists folate_ug numeric(7,1);
alter table public.meal_items add column if not exists b12_ug numeric(7,2);

-- save_meal from 002, now also storing the micronutrients.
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
    (meal_id, name, grams, kcal, protein_g, carbs_g, fat_g, fiber_g, sugar_g, sodium_mg, confidence, source,
     iron_mg, calcium_mg, folate_ug, b12_ug)
  select v_id, i.name, i.grams, i.kcal, i.protein_g, i.carbs_g, i.fat_g, i.fiber_g, i.sugar_g, i.sodium_mg,
         i.confidence, i.source, i.iron_mg, i.calcium_mg, i.folate_ug, i.b12_ug
  from jsonb_to_recordset(p_items) as i(
    name text, grams numeric, kcal numeric, protein_g numeric, carbs_g numeric, fat_g numeric,
    fiber_g numeric, sugar_g numeric, sodium_mg numeric, confidence numeric, source text,
    iron_mg numeric, calcium_mg numeric, folate_ug numeric, b12_ug numeric
  );

  return v_id;
end;
$$;

-- 2. Planned meals: a future (or today's) meal to log later.
--    items has the same shape as saved_meals.items.
create table if not exists public.planned_meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  meal_type text not null default 'lunch'
    check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack')),
  title text not null check (length(title) between 1 and 120),
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  created_at timestamptz not null default now()
);
create index if not exists planned_meals_user_day on public.planned_meals (user_id, day);
alter table public.planned_meals enable row level security;
drop policy if exists "own planned meals" on public.planned_meals;
create policy "own planned meals" on public.planned_meals
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 3. Grocery list.
create table if not exists public.grocery_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  quantity text check (quantity is null or length(quantity) <= 60),
  aisle text check (aisle is null or length(aisle) <= 40),
  checked boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.grocery_items enable row level security;
drop policy if exists "own grocery items" on public.grocery_items;
create policy "own grocery items" on public.grocery_items
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 4. Fasting window: eat between eating_start and eating_end ("HH:MM",
--    profile time zone).
alter table public.profiles add column if not exists fasting_enabled boolean not null default false;
alter table public.profiles add column if not exists eating_start text not null default '10:00'
  check (eating_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
alter table public.profiles add column if not exists eating_end text not null default '18:00'
  check (eating_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

-- 5. Read-only share link. Only the SHA-256 hash of the token is stored.
create table if not exists public.share_links (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz
);
alter table public.share_links enable row level security;
drop policy if exists "own share link" on public.share_links;
create policy "own share link" on public.share_links
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- What a share link shows: the last 7 days (in the owner's time zone) of
-- meal titles and totals, the goals and 30 days of weights. No photos, notes,
-- email or other personal data. Returns null for an unknown or expired link.
create or replace function public.shared_summary(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_tz text;
  v_today date;
begin
  select s.user_id into v_user
  from public.share_links s
  where s.token_hash = p_token_hash and (s.expires_at is null or s.expires_at > now());
  if v_user is null then
    return null;
  end if;
  select coalesce(p.time_zone, 'UTC') into v_tz from public.profiles p where p.id = v_user;
  v_tz := coalesce(v_tz, 'UTC');
  v_today := (now() at time zone v_tz)::date;

  return jsonb_build_object(
    'today', v_today,
    'goals', (
      select jsonb_build_object('kcal', p.goal_kcal, 'protein_g', p.goal_protein_g,
                                'carbs_g', p.goal_carbs_g, 'fat_g', p.goal_fat_g)
      from public.profiles p where p.id = v_user
    ),
    'meals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', (m.eaten_at at time zone v_tz)::date,
        'time', to_char(m.eaten_at at time zone v_tz, 'HH24:MI'),
        'meal_type', m.meal_type,
        'title', coalesce(m.title, (select string_agg(i.name, ', ') from public.meal_items i where i.meal_id = m.id)),
        'kcal', (select coalesce(sum(i.kcal), 0) from public.meal_items i where i.meal_id = m.id),
        'protein_g', (select coalesce(sum(i.protein_g), 0) from public.meal_items i where i.meal_id = m.id),
        'carbs_g', (select coalesce(sum(i.carbs_g), 0) from public.meal_items i where i.meal_id = m.id),
        'fat_g', (select coalesce(sum(i.fat_g), 0) from public.meal_items i where i.meal_id = m.id)
      ) order by m.eaten_at)
      from public.meals m
      where m.user_id = v_user
        and (m.eaten_at at time zone v_tz)::date > v_today - 7
        and (m.eaten_at at time zone v_tz)::date <= v_today
    ), '[]'::jsonb),
    'weights', coalesce((
      select jsonb_agg(jsonb_build_object('day', w.measured_on, 'kg', w.kg) order by w.measured_on)
      from public.weights w
      where w.user_id = v_user and w.measured_on > v_today - 30
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.shared_summary(text) from public;
grant execute on function public.shared_summary(text) to anon, authenticated;
