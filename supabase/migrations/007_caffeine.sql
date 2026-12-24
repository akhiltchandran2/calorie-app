-- Caffeine log (Dec 2026). One row per drink. Additive only.
create table if not exists public.caffeine_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  taken_at timestamptz not null default now(),
  drink text not null check (length(drink) between 1 and 60),
  mg integer not null check (mg between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists caffeine_logs_user_taken_idx on public.caffeine_logs (user_id, taken_at desc);
alter table public.caffeine_logs enable row level security;
create policy "own caffeine" on public.caffeine_logs
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
