-- 0009: who trained which day this week, nudges, and a notifications inbox. Re-runnable.
-- Days are only visible to friends of people who share workouts (Privacy). A nudge is a friendly "time for today's
-- workout", at most once a day per friend, never after they have trained that day, and anyone can turn nudges off.

-- Days someone finished a workout (their own phone's date). Nothing else about the workout is stored here.
create table if not exists public.workout_days (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);
alter table public.workout_days enable row level security;
drop policy if exists wd_read on public.workout_days;
create policy wd_read on public.workout_days for select to authenticated using (
  user_id = auth.uid() or (private.friend_of_me(user_id) and not private.blocked_with_me(user_id)
    and exists (select 1 from public.public_profiles p where p.id = user_id and p.share_workouts)));
revoke insert, update, delete, truncate on public.workout_days from anon, authenticated;
revoke all on public.workout_days from anon;
grant select on public.workout_days to authenticated;

create or replace function public.fs_log_days(p_caller uuid, p_days date[])
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if p_days is null or coalesce(array_length(p_days, 1), 0) > 14 then return jsonb_build_object('error', 'bad_input'); end if;
  insert into workout_days (user_id, day)
    select p_caller, d from unnest(p_days) as d where d between current_date - 8 and current_date + 1
  on conflict do nothing;
  get diagnostics n = row_count;
  delete from workout_days where user_id = p_caller and day < current_date - 60;   -- keep about two months
  return jsonb_build_object('ok', true, 'added', n);
end $$;

-- Nudges
alter table public.public_profiles add column if not exists allow_nudges boolean not null default true;
create table if not exists public.nudges (
  id bigint generated always as identity primary key,
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  constraint nu_not_self check (from_user <> to_user),
  constraint nu_once unique (from_user, to_user, day)
);
alter table public.nudges enable row level security;
drop policy if exists nu_read on public.nudges;
create policy nu_read on public.nudges for select to authenticated using (auth.uid() in (from_user, to_user));
revoke insert, update, delete, truncate on public.nudges from anon, authenticated;
revoke all on public.nudges from anon;
grant select on public.nudges to authenticated;

create or replace function public.fs_nudge(p_caller uuid, p_friend uuid, p_day date)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_friend is null or p_friend = p_caller or p_day is null or p_day not between current_date - 1 and current_date + 1 then
    return jsonb_build_object('error', 'bad_input'); end if;
  if not exists (select 1 from friendships where status = 'accepted' and ((requester = p_caller and addressee = p_friend) or (requester = p_friend and addressee = p_caller)))
     or exists (select 1 from blocks where (blocker = p_caller and blocked = p_friend) or (blocker = p_friend and blocked = p_caller)) then
    return jsonb_build_object('error', 'not_friends'); end if;
  if not coalesce((select allow_nudges from public_profiles where id = p_friend), true) then return jsonb_build_object('error', 'nudges_off'); end if;
  if exists (select 1 from workout_days where user_id = p_friend and day = p_day) then return jsonb_build_object('error', 'already_done'); end if;
  insert into nudges (from_user, to_user, day) values (p_caller, p_friend, p_day) on conflict do nothing;
  if not found then return jsonb_build_object('error', 'already_nudged'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fs_set_nudges(p_caller uuid, p_allow boolean)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_allow is null then return jsonb_build_object('error', 'bad_input'); end if;
  update public_profiles set allow_nudges = p_allow where id = p_caller;
  return jsonb_build_object('ok', true);
end $$;

-- Notifications inbox, filled by the database itself (so nothing can be faked from a phone).
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  actor uuid references auth.users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint no_kind check (kind in ('request', 'accepted', 'nudge', 'cheer', 'duel', 'duel_beaten', 'challenge')),
  constraint no_body check (char_length(body) between 1 and 140)
);
create index if not exists notifications_recent on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists no_read on public.notifications;
create policy no_read on public.notifications for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete, truncate on public.notifications from anon, authenticated;
revoke all on public.notifications from anon;
grant select on public.notifications to authenticated;

create or replace function public.fs_name(p uuid) returns text language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select username from public_profiles where id = p), 'Someone') $$;
create or replace function public.fs_notify(p_to uuid, p_kind text, p_actor uuid, p_body text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_to is null or p_to = p_actor then return; end if;
  if exists (select 1 from blocks where (blocker = p_to and blocked = p_actor) or (blocker = p_actor and blocked = p_to)) then return; end if;
  insert into notifications (user_id, kind, actor, body) values (p_to, p_kind, p_actor, left(p_body, 140));
end $$;

create or replace function public.fs_notifications_read(p_caller uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update notifications set read_at = now() where user_id = p_caller and read_at is null;
  delete from notifications where user_id = p_caller and created_at < now() - interval '30 days';
  return jsonb_build_object('ok', true);
end $$;

-- Triggers that write the notifications.
create or replace function public.fs_tg_friendships() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform fs_notify(new.addressee, 'request', new.requester, fs_name(new.requester) || ' sent you a friend request');
  elsif tg_op = 'UPDATE' and new.status = 'accepted' and old.status = 'pending' then
    perform fs_notify(new.requester, 'accepted', new.addressee, fs_name(new.addressee) || ' accepted your friend request');
  end if;
  return new;
end $$;
drop trigger if exists friendships_notify on public.friendships;
create trigger friendships_notify after insert or update of status on public.friendships for each row execute function public.fs_tg_friendships();

create or replace function public.fs_tg_nudges() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform fs_notify(new.to_user, 'nudge', new.from_user, fs_name(new.from_user) || ' nudged you: time for today''s workout 💪');
  return new;
end $$;
drop trigger if exists nudges_notify on public.nudges;
create trigger nudges_notify after insert on public.nudges for each row execute function public.fs_tg_nudges();

create or replace function public.fs_tg_cheers() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare owner uuid;
begin
  select user_id into owner from activity where id = new.activity_id;
  perform fs_notify(owner, 'cheer', new.user_id, fs_name(new.user_id) || ' cheered your post ' || case new.kind when 'fire' then '🔥' when 'strong' then '💪' else '👏' end);
  return new;
end $$;
drop trigger if exists cheers_notify on public.cheers;
create trigger cheers_notify after insert on public.cheers for each row execute function public.fs_tg_cheers();

create or replace function public.fs_tg_duels() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    perform fs_notify(new.opponent, 'duel', new.challenger, fs_name(new.challenger) || ' challenged you to a duel');
  elsif new.status = 'beaten' and old.status = 'open' then
    perform fs_notify(new.challenger, 'duel_beaten', new.opponent, fs_name(new.opponent) || ' beat your duel');
  end if;
  return new;
end $$;
drop trigger if exists duels_notify on public.duels;
create trigger duels_notify after insert or update of status on public.duels for each row execute function public.fs_tg_duels();

create or replace function public.fs_tg_participants() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare ch challenges%rowtype;
begin
  select * into ch from challenges where id = new.challenge_id;
  if found and new.user_id <> ch.created_by then
    perform fs_notify(new.user_id, 'challenge', ch.created_by, fs_name(ch.created_by) || case when ch.kind = 'raid' then ' added you to a squad raid' else ' added you to a weekly challenge' end);
  end if;
  return new;
end $$;
drop trigger if exists participants_notify on public.challenge_participants;
create trigger participants_notify after insert on public.challenge_participants for each row execute function public.fs_tg_participants();

-- Only the server (behind the login check in the friends function) may call these.
do $$
declare fn text;
begin
  foreach fn in array array['fs_log_days(uuid,date[])', 'fs_nudge(uuid,uuid,date)', 'fs_set_nudges(uuid,boolean)', 'fs_notifications_read(uuid)',
    'fs_notify(uuid,text,uuid,text)', 'fs_name(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
    execute format('grant execute on function public.%s to service_role', fn);
  end loop;
end $$;
