-- Calorie app schema. Run once in Supabase Dashboard > SQL Editor.
-- Every table is protected by Row Level Security: a row is visible and
-- writable only by the signed-in user who owns it.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  -- Daily goals (Phase 3 adds a setup screen; defaults are placeholders).
  goal_kcal integer not null default 2000 check (goal_kcal > 0),
  goal_protein_g integer not null default 120 check (goal_protein_g >= 0),
  goal_carbs_g integer not null default 220 check (goal_carbs_g >= 0),
  goal_fat_g integer not null default 65 check (goal_fat_g >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  eaten_at timestamptz not null default now(),
  meal_type text not null default 'snack'
    check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack')),
  photo_path text, -- path inside the private "meal-photos" bucket
  note text,
  created_at timestamptz not null default now()
);
create index if not exists meals_user_eaten_idx on public.meals (user_id, eaten_at desc);

create table if not exists public.meal_items (
  id uuid primary key default gen_random_uuid(),
  meal_id uuid not null references public.meals (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(name) between 1 and 200),
  grams numeric(7,1) not null check (grams >= 0),
  kcal numeric(7,1) not null check (kcal >= 0),
  protein_g numeric(6,1) not null default 0 check (protein_g >= 0),
  carbs_g numeric(6,1) not null default 0 check (carbs_g >= 0),
  fat_g numeric(6,1) not null default 0 check (fat_g >= 0),
  fiber_g numeric(6,1) not null default 0 check (fiber_g >= 0),
  sugar_g numeric(6,1) not null default 0 check (sugar_g >= 0),
  sodium_mg numeric(7,1) not null default 0 check (sodium_mg >= 0),
  -- 0..1 model confidence; null for manual entries (treated as exact).
  confidence numeric(3,2) check (confidence between 0 and 1),
  source text not null check (source in ('photo', 'barcode', 'manual')),
  created_at timestamptz not null default now()
);
create index if not exists meal_items_meal_idx on public.meal_items (meal_id);

create table if not exists public.weights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  measured_on date not null default current_date,
  kg numeric(5,2) not null check (kg > 0),
  unique (user_id, measured_on)
);

-- Row Level Security ---------------------------------------------------------
alter table public.profiles   enable row level security;
alter table public.meals      enable row level security;
alter table public.meal_items enable row level security;
alter table public.weights    enable row level security;

create policy "own profile" on public.profiles
  for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "own meals" on public.meals
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- An item must belong to the user AND sit inside one of the user's meals.
create policy "own meal items" on public.meal_items
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.meals m where m.id = meal_id and m.user_id = (select auth.uid()))
  );

create policy "own weights" on public.weights
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Create a profile row automatically for each new user.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Photo storage: private bucket, files stored under "<user id>/<file>".
insert into storage.buckets (id, name, public)
values ('meal-photos', 'meal-photos', false)
on conflict (id) do nothing;

create policy "own photos read" on storage.objects
  for select to authenticated
  using (bucket_id = 'meal-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "own photos write" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'meal-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "own photos delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'meal-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
