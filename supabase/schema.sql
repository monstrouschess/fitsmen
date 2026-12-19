-- Superseded by numbered migrations in supabase/migrations/ (run them in order: 0001, 0002, ...).
-- Kept so older instructions still work: this is the same as 0001_profiles.sql.
-- Run once in Supabase: SQL Editor > New query > paste > Run.
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  data jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "own row read" on public.profiles;
drop policy if exists "own row insert" on public.profiles;
drop policy if exists "own row update" on public.profiles;
drop policy if exists "own row delete" on public.profiles;
create policy "own row read" on public.profiles for select using (auth.uid() = id);
create policy "own row insert" on public.profiles for insert with check (auth.uid() = id);
create policy "own row update" on public.profiles for update using (auth.uid() = id);
create policy "own row delete" on public.profiles for delete using (auth.uid() = id);
