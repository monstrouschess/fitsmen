-- 0007: friends activity feed ("kai finished Upper body", "maya set a new record: 31 push-ups"). Re-runnable.
-- The server writes the wording; the app only says which workout. Workouts appear only if "Workouts" is shared in Privacy.
create table if not exists public.activity (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  body text not null,
  created_at timestamptz not null default now(),
  constraint ac_kind check (kind in ('workout', 'record', 'duel')),
  constraint ac_body check (char_length(body) between 1 and 120)
);
create index if not exists activity_recent on public.activity (created_at desc);
alter table public.activity enable row level security;
drop policy if exists ac_read on public.activity;
create policy ac_read on public.activity for select to authenticated using (
  user_id = auth.uid() or (private.friend_of_me(user_id) and not private.blocked_with_me(user_id)));
revoke insert, update, delete, truncate on public.activity from anon, authenticated;
revoke all on public.activity from anon;
grant select on public.activity to authenticated;

-- A finished workout. At most 10 a day per person; nothing is posted unless they share workouts.
create or replace function public.fs_post_workout(p_caller uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare p public_profiles%rowtype; clean text;
begin
  select * into p from public_profiles where id = p_caller;
  if not found then return jsonb_build_object('error', 'no_profile'); end if;
  if not p.share_workouts then return jsonb_build_object('ok', true, 'posted', false); end if;
  clean := left(regexp_replace(coalesce(p_name, ''), '[^[:alnum:] &+/,.''-]', '', 'g'), 40);
  if char_length(trim(clean)) = 0 then clean := 'a workout'; end if;
  if (select count(*) from activity where user_id = p_caller and created_at > now() - interval '1 day') >= 10 then
    return jsonb_build_object('ok', true, 'posted', false); end if;
  insert into activity (user_id, kind, body) values (p_caller, 'workout', 'finished ' || trim(clean));
  return jsonb_build_object('ok', true, 'posted', true);
end $$;
revoke all on function public.fs_post_workout(uuid, text) from public, anon, authenticated;
grant execute on function public.fs_post_workout(uuid, text) to service_role;

-- New records and duel wins post themselves.
create or replace function public.fs_activity_from_records() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' or new.value > old.value then
    insert into activity (user_id, kind, body) values (new.user_id, 'record',
      'set a new record: ' || new.value || case new.exercise when 'plank' then ' s plank' when 'pushup' then ' push-ups' when 'squat' then ' squats' else ' sit-ups' end);
  end if;
  return new;
end $$;
revoke all on function public.fs_activity_from_records() from public, anon, authenticated;
drop trigger if exists records_activity on public.records;
create trigger records_activity after insert or update of value on public.records for each row execute function public.fs_activity_from_records();

create or replace function public.fs_activity_from_duels() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status = 'beaten' and old.status = 'open' then
    insert into activity (user_id, kind, body) values (new.opponent, 'duel',
      'won a duel with ' || new.beat_value || case new.exercise when 'plank' then ' s plank' when 'pushup' then ' push-ups' when 'squat' then ' squats' else ' sit-ups' end);
  end if;
  return new;
end $$;
revoke all on function public.fs_activity_from_duels() from public, anon, authenticated;
drop trigger if exists duels_activity on public.duels;
create trigger duels_activity after update of status on public.duels for each row execute function public.fs_activity_from_duels();
