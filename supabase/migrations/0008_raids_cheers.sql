-- 0008: co-op squad raids and cheers on the friends feed. Re-runnable.
-- A raid is a weekly challenge where a squad (you and up to 9 friends) fights a boss together: every set anyone finishes
-- this week is one hit. The boss has 30 HP per squad member. Nobody is ranked, nobody loses anything, quiet weeks are fine.

-- Raids are a kind of weekly challenge.
alter table public.challenges drop constraint if exists ch_kind;
alter table public.challenges add constraint ch_kind check (kind in ('workouts', 'sets', 'habit_checkins', 'raid'));
alter table public.challenges add column if not exists defeated_at timestamptz;

create or replace function public.fs_challenge_cap(p_kind text) returns int language sql immutable as $$
  select case p_kind when 'workouts' then 21 when 'sets' then 400 when 'habit_checkins' then 210 when 'raid' then 400 end $$;
create or replace function public.fs_raid_hp(p_members int) returns int language sql immutable as $$ select 30 * greatest(1, p_members) $$;

create or replace function public.fs_challenge_create(p_caller uuid, p_kind text, p_friends uuid[])
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare c uuid; f uuid; n int := coalesce(array_length(p_friends, 1), 0);
begin
  if p_kind not in ('workouts', 'sets', 'habit_checkins', 'raid') or n < 1 or n > 9 then return jsonb_build_object('error', 'bad_input'); end if;
  foreach f in array p_friends loop
    if not exists (select 1 from friendships where status = 'accepted' and ((requester = p_caller and addressee = f) or (requester = f and addressee = p_caller)))
       or exists (select 1 from blocks where (blocker = p_caller and blocked = f) or (blocker = f and blocked = p_caller)) then
      return jsonb_build_object('error', 'not_friends'); end if;
  end loop;
  if (select count(*) from challenges where created_by = p_caller and week_start = fs_week_start()) >= 5 then
    return jsonb_build_object('error', 'too_many'); end if;
  insert into challenges (kind, week_start, created_by) values (p_kind, fs_week_start(), p_caller) returning id into c;
  insert into challenge_participants (challenge_id, user_id) select c, x from unnest(array_append(p_friends, p_caller)) as x on conflict do nothing;
  insert into challenge_progress (challenge_id, user_id) select c, x from unnest(array_append(p_friends, p_caller)) as x on conflict do nothing;
  return jsonb_build_object('ok', true, 'id', c);
end $$;

-- Progress, and the moment a raid boss goes down (once): the squad gets a feed post.
alter table public.activity drop constraint if exists ac_kind;
alter table public.activity add constraint ac_kind check (kind in ('workout', 'record', 'duel', 'raid'));

create or replace function public.fs_challenge_progress(p_caller uuid, p_challenge uuid, p_value int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare ch challenges%rowtype; members int; total int; defeated boolean := false;
begin
  select * into ch from challenges where id = p_challenge;
  if not found or not exists (select 1 from challenge_participants where challenge_id = p_challenge and user_id = p_caller) then
    return jsonb_build_object('error', 'not_found'); end if;
  if ch.week_start <> fs_week_start() then return jsonb_build_object('error', 'challenge_ended'); end if;
  if p_value is null or p_value < 0 or p_value > fs_challenge_cap(ch.kind) then return jsonb_build_object('error', 'bad_value'); end if;
  insert into challenge_progress (challenge_id, user_id, value) values (p_challenge, p_caller, p_value)
  on conflict (challenge_id, user_id) do update set value = excluded.value, updated_at = now();
  if ch.kind = 'raid' and ch.defeated_at is null then
    select count(*), coalesce(sum(value), 0) into members, total from challenge_progress where challenge_id = p_challenge;
    if total >= fs_raid_hp(members) then
      update challenges set defeated_at = now() where id = p_challenge and defeated_at is null;
      if found then
        defeated := true;
        insert into activity (user_id, kind, body)
          select user_id, 'raid', 'beat the weekly boss with their squad of ' || members from challenge_participants where challenge_id = p_challenge;
      end if;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'defeated', defeated);
end $$;

create or replace function public.fs_challenge_standings(p_caller uuid, p_challenge uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare ch challenges%rowtype; entries jsonb; members int;
begin
  select * into ch from challenges where id = p_challenge;
  if not found or not exists (select 1 from challenge_participants where challenge_id = p_challenge and user_id = p_caller) then
    return jsonb_build_object('error', 'not_found'); end if;
  -- Alphabetical, not ranked: nobody is shown as "last".
  select coalesce(jsonb_agg(jsonb_build_object('userId', pr.user_id, 'username', pp.username, 'avatar', pp.avatar, 'value', pr.value, 'you', pr.user_id = p_caller) order by pp.username), '[]'::jsonb)
  into entries
  from challenge_progress pr join public_profiles pp on pp.id = pr.user_id
  where pr.challenge_id = p_challenge
    and (pr.user_id = p_caller or not exists (select 1 from blocks where (blocker = p_caller and blocked = pr.user_id) or (blocker = pr.user_id and blocked = p_caller)));
  select count(*) into members from challenge_progress where challenge_id = p_challenge;
  return jsonb_build_object('ok', true, 'id', ch.id, 'kind', ch.kind, 'weekStart', ch.week_start, 'active', ch.week_start = fs_week_start(),
    'total', (select coalesce(sum(value), 0) from challenge_progress where challenge_id = p_challenge), 'entries', entries,
    'hp', case when ch.kind = 'raid' then fs_raid_hp(members) end, 'defeatedAt', ch.defeated_at);
end $$;

-- Cheers: a friend can cheer a feed post (fire, strong, clap). Tapping again takes it back. Only friends see them.
create table if not exists public.cheers (
  activity_id bigint not null references public.activity(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now(),
  primary key (activity_id, user_id, kind),
  constraint chr_kind check (kind in ('fire', 'strong', 'clap'))
);
alter table public.cheers enable row level security;
drop policy if exists chr_read on public.cheers;
create policy chr_read on public.cheers for select to authenticated using (
  (user_id = auth.uid() or (private.friend_of_me(user_id) and not private.blocked_with_me(user_id)))
  and exists (select 1 from public.activity a where a.id = activity_id
    and (a.user_id = auth.uid() or (private.friend_of_me(a.user_id) and not private.blocked_with_me(a.user_id)))));
revoke insert, update, delete, truncate on public.cheers from anon, authenticated;
revoke all on public.cheers from anon;
grant select on public.cheers to authenticated;

create or replace function public.fs_cheer(p_caller uuid, p_activity bigint, p_kind text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare owner uuid;
begin
  if p_kind is null or p_kind not in ('fire', 'strong', 'clap') or p_activity is null then return jsonb_build_object('error', 'bad_input'); end if;
  select user_id into owner from activity where id = p_activity;
  if owner is null then return jsonb_build_object('error', 'not_found'); end if;
  if owner = p_caller then return jsonb_build_object('error', 'bad_input'); end if;
  if not exists (select 1 from friendships where status = 'accepted' and ((requester = p_caller and addressee = owner) or (requester = owner and addressee = p_caller)))
     or exists (select 1 from blocks where (blocker = p_caller and blocked = owner) or (blocker = owner and blocked = p_caller)) then
    return jsonb_build_object('error', 'not_friends'); end if;
  if exists (select 1 from cheers where activity_id = p_activity and user_id = p_caller and kind = p_kind) then
    delete from cheers where activity_id = p_activity and user_id = p_caller and kind = p_kind;
    return jsonb_build_object('ok', true, 'on', false);
  end if;
  if (select count(*) from cheers where user_id = p_caller and created_at > now() - interval '1 day') >= 300 then
    return jsonb_build_object('error', 'too_many'); end if;
  insert into cheers (activity_id, user_id, kind) values (p_activity, p_caller, p_kind);
  return jsonb_build_object('ok', true, 'on', true);
end $$;

do $$
declare fn text;
begin
  foreach fn in array array['fs_challenge_create(uuid,text,uuid[])', 'fs_challenge_progress(uuid,uuid,int)', 'fs_challenge_standings(uuid,uuid)', 'fs_cheer(uuid,bigint,text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
    execute format('grant execute on function public.%s to service_role', fn);
  end loop;
end $$;
