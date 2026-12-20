-- 0004: "Set a record". Each person's best single set per exercise, shown on the friends record board. Re-runnable.
-- Setting a record shares it with accepted friends (the screen says so). Only the best value is kept.
create table if not exists public.records (
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise text not null,
  value int not null,
  source text not null default 'manual',
  set_at timestamptz not null default now(),
  primary key (user_id, exercise),
  constraint rec_exercise check (exercise in ('pushup', 'squat', 'situp')),
  constraint rec_value check (value between 1 and 500),
  constraint rec_source check (source in ('camera', 'manual'))
);
alter table public.records enable row level security;

-- Readable by yourself and by accepted friends who are not blocked, like weekly_stats.
drop policy if exists rec_read on public.records;
create policy rec_read on public.records for select to authenticated using (
  user_id = auth.uid() or (private.friend_of_me(user_id) and not private.blocked_with_me(user_id)));

-- Writes only through fs_set_record (service_role, via the friends Edge Function).
revoke insert, update, delete, truncate on public.records from anon, authenticated;
revoke all on public.records from anon;
grant select on public.records to authenticated;

create or replace function public.fs_set_record(p_caller uuid, p_exercise text, p_value int, p_source text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare old int;
begin
  if not exists (select 1 from public_profiles where id = p_caller) then return jsonb_build_object('error', 'no_profile'); end if;
  if p_exercise is null or p_exercise not in ('pushup', 'squat', 'situp') or p_value is null or p_value not between 1 and 500
     or p_source is null or p_source not in ('camera', 'manual') then
    return jsonb_build_object('error', 'bad_input'); end if;
  select value into old from records where user_id = p_caller and exercise = p_exercise;
  if old is not null and old >= p_value then
    return jsonb_build_object('ok', true, 'improved', false, 'best', old);
  end if;
  insert into records (user_id, exercise, value, source, set_at) values (p_caller, p_exercise, p_value, p_source, now())
  on conflict (user_id, exercise) do update set value = excluded.value, source = excluded.source, set_at = excluded.set_at;
  return jsonb_build_object('ok', true, 'improved', true, 'best', p_value, 'previous', old);
end $$;
revoke all on function public.fs_set_record(uuid, text, int, text) from public, anon, authenticated;
grant execute on function public.fs_set_record(uuid, text, int, text) to service_role;
