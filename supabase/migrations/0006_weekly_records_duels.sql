-- 0006: weekly record board and 1v1 duels. Re-runnable.

-- Best camera-counted score per person, exercise and week (weeks start on Monday, UTC, like weekly_stats).
create table if not exists public.record_weekly (
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise text not null,
  week_start date not null,
  value int not null,
  primary key (user_id, exercise, week_start),
  constraint rw_exercise check (exercise in ('pushup', 'squat', 'situp', 'plank')),
  constraint rw_value check (value between 1 and 3600)
);
alter table public.record_weekly enable row level security;
drop policy if exists rw_read on public.record_weekly;
create policy rw_read on public.record_weekly for select to authenticated using (
  user_id = auth.uid() or (private.friend_of_me(user_id) and not private.blocked_with_me(user_id)));
revoke insert, update, delete, truncate on public.record_weekly from anon, authenticated;
revoke all on public.record_weekly from anon;
grant select on public.record_weekly to authenticated;

-- A duel: the challenger's best becomes the target; the opponent has 24 hours to beat it with one camera-counted set.
create table if not exists public.duels (
  id uuid primary key default gen_random_uuid(),
  challenger uuid not null references auth.users(id) on delete cascade,
  opponent uuid not null references auth.users(id) on delete cascade,
  exercise text not null,
  target int not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  status text not null default 'open',
  beat_value int,
  constraint du_exercise check (exercise in ('pushup', 'squat', 'situp', 'plank')),
  constraint du_status check (status in ('open', 'beaten')),
  constraint du_people check (challenger <> opponent)
);
create index if not exists duels_opponent on public.duels (opponent, exercise, status);
alter table public.duels enable row level security;
drop policy if exists du_read on public.duels;
create policy du_read on public.duels for select to authenticated using (auth.uid() in (challenger, opponent));
revoke insert, update, delete, truncate on public.duels from anon, authenticated;
revoke all on public.duels from anon;
grant select on public.duels to authenticated;

-- Saving a set now also keeps the weekly best and settles open duels the set beats.
create or replace function public.fs_set_record(p_caller uuid, p_exercise text, p_value int, p_source text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare old int; duels_won int;
begin
  if not exists (select 1 from public_profiles where id = p_caller) then return jsonb_build_object('error', 'no_profile'); end if;
  if p_exercise is null or p_exercise not in ('pushup', 'squat', 'situp', 'plank') or p_value is null
     or p_value not between 1 and (case when p_exercise = 'plank' then 3600 else 500 end)
     or p_source is distinct from 'camera' then
    return jsonb_build_object('error', 'bad_input'); end if;
  insert into record_weekly (user_id, exercise, week_start, value) values (p_caller, p_exercise, fs_week_start(), p_value)
  on conflict (user_id, exercise, week_start) do update set value = greatest(record_weekly.value, excluded.value);
  update duels set status = 'beaten', beat_value = p_value
    where opponent = p_caller and exercise = p_exercise and status = 'open' and now() < expires_at and p_value > target;
  get diagnostics duels_won = row_count;
  select value into old from records where user_id = p_caller and exercise = p_exercise;
  if old is not null and old >= p_value then
    return jsonb_build_object('ok', true, 'improved', false, 'best', old, 'duelsWon', duels_won);
  end if;
  insert into records (user_id, exercise, value, source, set_at) values (p_caller, p_exercise, p_value, 'camera', now())
  on conflict (user_id, exercise) do update set value = excluded.value, source = 'camera', set_at = excluded.set_at;
  return jsonb_build_object('ok', true, 'improved', true, 'best', p_value, 'previous', old, 'duelsWon', duels_won);
end $$;
revoke all on function public.fs_set_record(uuid, text, int, text) from public, anon, authenticated;
grant execute on function public.fs_set_record(uuid, text, int, text) to service_role;

-- Challenge a friend. The target is the challenger's own best, so you can only duel on something you have done.
create or replace function public.fs_duel_create(p_caller uuid, p_opponent uuid, p_exercise text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare best int; new_id uuid;
begin
  if p_exercise is null or p_exercise not in ('pushup', 'squat', 'situp', 'plank') or p_opponent is null or p_opponent = p_caller then
    return jsonb_build_object('error', 'bad_input'); end if;
  if not exists (select 1 from friendships where status = 'accepted'
      and ((requester = p_caller and addressee = p_opponent) or (requester = p_opponent and addressee = p_caller))) then
    return jsonb_build_object('error', 'not_friends'); end if;
  if exists (select 1 from blocks where (blocker = p_caller and blocked = p_opponent) or (blocker = p_opponent and blocked = p_caller)) then
    return jsonb_build_object('error', 'not_friends'); end if;
  select value into best from records where user_id = p_caller and exercise = p_exercise;
  if best is null then return jsonb_build_object('error', 'no_record'); end if;
  if exists (select 1 from duels where challenger = p_caller and opponent = p_opponent and exercise = p_exercise and status = 'open' and now() < expires_at) then
    return jsonb_build_object('error', 'duel_open'); end if;
  if (select count(*) from duels where challenger = p_caller and status = 'open' and now() < expires_at) >= 5 then
    return jsonb_build_object('error', 'too_many'); end if;
  insert into duels (challenger, opponent, exercise, target) values (p_caller, p_opponent, p_exercise, best) returning id into new_id;
  return jsonb_build_object('ok', true, 'id', new_id, 'target', best);
end $$;
revoke all on function public.fs_duel_create(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.fs_duel_create(uuid, uuid, text) to service_role;
