-- Water log (Nov 2026). Run once in Supabase Dashboard > SQL Editor,
-- after 002_features.sql. Safe to re-run.

-- Daily water goal, in millilitres.
alter table public.profiles
  add column if not exists goal_water_ml integer not null default 2500
  check (goal_water_ml between 250 and 10000);

-- One row per user per local day with the running total.
create table if not exists public.water (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  logged_on date not null,
  ml integer not null default 0 check (ml between 0 and 20000),
  updated_at timestamptz not null default now(),
  primary key (user_id, logged_on)
);
alter table public.water enable row level security;
drop policy if exists "own water" on public.water;
create policy "own water" on public.water
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Add (or, with a negative amount, remove) water for a day in one atomic step,
-- so quick repeated taps never lose an update. Returns the new total.
-- Runs as the caller, so Row Level Security still applies.
create or replace function public.add_water(p_day date, p_ml integer)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ml integer;
begin
  if p_day is null or p_ml is null or abs(p_ml) > 5000 then
    raise exception 'Invalid water amount';
  end if;
  insert into public.water (logged_on, ml)
  values (p_day, greatest(0, p_ml))
  on conflict (user_id, logged_on) do update
    set ml = least(20000, greatest(0, public.water.ml + p_ml)), updated_at = now()
  returning ml into v_ml;
  return v_ml;
end;
$$;
