-- 0002: Friends, blocks, reports, weekly challenges and shareable weekly stats.
-- Security model
--   * Clients (anon / authenticated) can only SELECT, and RLS limits every read to rows they are allowed to see.
--   * Every write goes through the `friends` Edge Function, which verifies the caller's JWT and then calls the
--     fs_* functions below with the caller's id. Those functions are executable by service_role ONLY.
--   * Nothing here can read another user's profiles.data, journal, habits or raw workouts.
--   * Shared numbers are stored only when the owner chose to share them; hidden values are stored as NULL.
-- Re-runnable: every object is created with "if not exists" or replaced.

create schema if not exists private;
grant usage on schema private to authenticated, service_role;

/* ------------------------------------------------------------------ tables */
create table if not exists public.public_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  avatar text not null default 'flash',
  border smallint not null default 1,
  level int,
  rank text,
  invite_code text not null,
  share_level boolean not null default true,
  share_xp boolean not null default false,
  share_workouts boolean not null default false,
  share_records boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pp_username_format check (username ~ '^[a-z0-9_]{3,20}$'),
  constraint pp_avatar_format check (avatar ~ '^[a-z-]{1,24}$'),
  constraint pp_border_range check (border between 0 and 9),
  constraint pp_level_range check (level is null or level between 1 and 1000),
  constraint pp_rank_len check (rank is null or char_length(rank) <= 40),
  constraint pp_invite_format check (invite_code ~ '^[A-Z0-9]{8}$')
);
create unique index if not exists public_profiles_username_key on public.public_profiles (username);
create unique index if not exists public_profiles_invite_key on public.public_profiles (invite_code);

create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references auth.users(id) on delete cascade,
  addressee uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fr_status check (status in ('pending', 'accepted', 'declined', 'blocked')),
  constraint fr_not_self check (requester <> addressee)
);
create unique index if not exists friendships_pair_key on public.friendships (least(requester, addressee), greatest(requester, addressee));

create table if not exists public.blocks (
  blocker uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  constraint bl_not_self check (blocker <> blocked)
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null references auth.users(id) on delete cascade,
  reported uuid not null references auth.users(id) on delete cascade,
  category text not null,
  details text not null default '',
  created_at timestamptz not null default now(),
  constraint rp_category check (category in ('spam', 'harassment', 'inappropriate_name', 'other')),
  constraint rp_details_len check (char_length(details) <= 500)
);

create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  week_start date not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint ch_kind check (kind in ('workouts', 'sets', 'habit_checkins'))
);

create table if not exists public.challenge_participants (
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);

create table if not exists public.challenge_progress (
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  value int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (challenge_id, user_id),
  constraint cp_value_range check (value between 0 and 400)
);

-- Only safe aggregate numbers. NULL means "not shared".
create table if not exists public.weekly_stats (
  user_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null,
  xp int,
  workouts int,
  records jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, week_start),
  constraint ws_xp_range check (xp is null or xp between 0 and 10000000),
  constraint ws_workouts_range check (workouts is null or workouts between 0 and 21),
  constraint ws_records_shape check (records is null or (jsonb_typeof(records) = 'array' and jsonb_array_length(records) <= 20))
);

/* --------------------------------------------- policy helpers (not exposed) */
-- Each helper answers only about the CALLER and one other person, so it cannot be used to map anyone else's friends.
create or replace function private.blocked_with_me(other uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.blocks
    where (blocker = auth.uid() and blocked = other) or (blocker = other and blocked = auth.uid()));
$$;
create or replace function private.friend_of_me(other uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.friendships where status = 'accepted'
    and ((requester = auth.uid() and addressee = other) or (requester = other and addressee = auth.uid())));
$$;
create or replace function private.pending_with_me(other uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.friendships where status = 'pending'
    and ((requester = auth.uid() and addressee = other) or (requester = other and addressee = auth.uid())));
$$;
create or replace function private.in_challenge(c uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.challenge_participants where challenge_id = c and user_id = auth.uid());
$$;
revoke all on function private.blocked_with_me(uuid), private.friend_of_me(uuid), private.pending_with_me(uuid), private.in_challenge(uuid) from public, anon;
grant execute on function private.blocked_with_me(uuid), private.friend_of_me(uuid), private.pending_with_me(uuid), private.in_challenge(uuid) to authenticated, service_role;

/* ------------------------------------------------------------- RLS: reads */
alter table public.public_profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_participants enable row level security;
alter table public.challenge_progress enable row level security;
alter table public.weekly_stats enable row level security;

drop policy if exists pp_read on public.public_profiles;
create policy pp_read on public.public_profiles for select to authenticated using (
  id = auth.uid() or (not private.blocked_with_me(id) and (private.friend_of_me(id) or private.pending_with_me(id))));

drop policy if exists fr_read on public.friendships;
create policy fr_read on public.friendships for select to authenticated using (auth.uid() in (requester, addressee));

drop policy if exists bl_read on public.blocks;
create policy bl_read on public.blocks for select to authenticated using (blocker = auth.uid());

drop policy if exists rp_read on public.reports;
create policy rp_read on public.reports for select to authenticated using (reporter = auth.uid());

drop policy if exists ch_read on public.challenges;
create policy ch_read on public.challenges for select to authenticated using (private.in_challenge(id));

drop policy if exists cpa_read on public.challenge_participants;
create policy cpa_read on public.challenge_participants for select to authenticated using (
  private.in_challenge(challenge_id) and (user_id = auth.uid() or not private.blocked_with_me(user_id)));

drop policy if exists cpr_read on public.challenge_progress;
create policy cpr_read on public.challenge_progress for select to authenticated using (
  private.in_challenge(challenge_id) and (user_id = auth.uid() or not private.blocked_with_me(user_id)));

drop policy if exists ws_read on public.weekly_stats;
create policy ws_read on public.weekly_stats for select to authenticated using (
  user_id = auth.uid() or (private.friend_of_me(user_id) and not private.blocked_with_me(user_id)));

-- No insert/update/delete policies exist, and the privileges are removed too (defence in depth).
revoke insert, update, delete, truncate on public.public_profiles, public.friendships, public.blocks, public.reports,
  public.challenges, public.challenge_participants, public.challenge_progress, public.weekly_stats from anon, authenticated;
revoke select on public.public_profiles, public.friendships, public.blocks, public.reports,
  public.challenges, public.challenge_participants, public.challenge_progress, public.weekly_stats from anon;
grant select on public.public_profiles, public.friendships, public.blocks, public.reports,
  public.challenges, public.challenge_participants, public.challenge_progress, public.weekly_stats to authenticated;

/* ----------------------------------------- server functions (service_role) */
create or replace function public.fs_week_start() returns date language sql stable as $$ select date_trunc('week', now())::date $$;

create or replace function public.fs_upsert_profile(p_caller uuid, p_username text, p_avatar text, p_border int,
  p_share_level boolean, p_share_xp boolean, p_share_workouts boolean, p_share_records boolean)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare u text := lower(btrim(coalesce(p_username, ''))); code text; tries int := 0;
begin
  if u !~ '^[a-z0-9_]{3,20}$' then return jsonb_build_object('error', 'bad_username'); end if;
  if coalesce(p_avatar, '') !~ '^[a-z-]{1,24}$' or p_border is null or p_border not between 0 and 9 then return jsonb_build_object('error', 'bad_input'); end if;
  if exists (select 1 from public_profiles where username = u and id <> p_caller) then return jsonb_build_object('error', 'username_taken'); end if;
  if exists (select 1 from public_profiles where id = p_caller) then
    update public_profiles set username = u, avatar = p_avatar, border = p_border,
      share_level = coalesce(p_share_level, true), share_xp = coalesce(p_share_xp, false),
      share_workouts = coalesce(p_share_workouts, false), share_records = coalesce(p_share_records, false),
      level = case when coalesce(p_share_level, true) then level end, rank = case when coalesce(p_share_level, true) then rank end,
      updated_at = now()
    where id = p_caller;
  else
    loop
      code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
      exit when not exists (select 1 from public_profiles where invite_code = code);
      tries := tries + 1; if tries > 20 then return jsonb_build_object('error', 'try_again'); end if;
    end loop;
    insert into public_profiles (id, username, avatar, border, invite_code, share_level, share_xp, share_workouts, share_records)
    values (p_caller, u, p_avatar, p_border, code, coalesce(p_share_level, true), coalesce(p_share_xp, false), coalesce(p_share_workouts, false), coalesce(p_share_records, false));
  end if;
  -- Turning a share switch off also removes the already-published numbers.
  update weekly_stats set
    xp = case when coalesce(p_share_xp, false) then xp end,
    workouts = case when coalesce(p_share_workouts, false) then workouts end,
    records = case when coalesce(p_share_records, false) then records end,
    updated_at = now()
  where user_id = p_caller;
  return jsonb_build_object('ok', true, 'username', u);
end $$;

create or replace function public.fs_send_request(p_caller uuid, p_username text, p_invite text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare target uuid; f friendships%rowtype; pending_out int;
begin
  if not exists (select 1 from public_profiles where id = p_caller) then return jsonb_build_object('error', 'no_profile'); end if;
  if coalesce(p_invite, '') <> '' then select id into target from public_profiles where invite_code = upper(btrim(p_invite));
  else select id into target from public_profiles where username = lower(btrim(coalesce(p_username, ''))); end if;
  -- Blocked in either direction looks exactly like "not found", so a block is never revealed.
  if target is null or exists (select 1 from blocks where (blocker = p_caller and blocked = target) or (blocker = target and blocked = p_caller)) then
    return jsonb_build_object('error', 'not_found'); end if;
  if target = p_caller then return jsonb_build_object('error', 'self'); end if;
  select * into f from friendships where least(requester, addressee) = least(p_caller, target) and greatest(requester, addressee) = greatest(p_caller, target);
  if found then
    if f.status = 'accepted' then return jsonb_build_object('error', 'already_friends'); end if;
    if f.status = 'pending' and f.requester = p_caller then return jsonb_build_object('error', 'already_pending'); end if;
    if f.status = 'pending' and f.addressee = p_caller then
      update friendships set status = 'accepted', updated_at = now() where id = f.id;    -- they already asked you
      return jsonb_build_object('ok', true, 'status', 'accepted');
    end if;
    if f.status = 'declined' and f.requester = p_caller and f.updated_at > now() - interval '7 days' then
      return jsonb_build_object('error', 'try_later'); end if;
    update friendships set requester = p_caller, addressee = target, status = 'pending', updated_at = now() where id = f.id;
    return jsonb_build_object('ok', true, 'status', 'pending');
  end if;
  select count(*) into pending_out from friendships where requester = p_caller and status = 'pending';
  if pending_out >= 30 then return jsonb_build_object('error', 'too_many_pending'); end if;
  insert into friendships (requester, addressee) values (p_caller, target);
  return jsonb_build_object('ok', true, 'status', 'pending');
end $$;

create or replace function public.fs_respond(p_caller uuid, p_request uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- Only the person the request was sent TO can answer it.
  update friendships set status = case when p_accept then 'accepted' else 'declined' end, updated_at = now()
  where id = p_request and addressee = p_caller and status = 'pending';
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fs_remove(p_caller uuid, p_other uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- Removes a friend, or cancels a request in either direction.
  delete from friendships where least(requester, addressee) = least(p_caller, p_other) and greatest(requester, addressee) = greatest(p_caller, p_other)
    and status in ('accepted', 'pending');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fs_block(p_caller uuid, p_other uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_other is null or p_other = p_caller then return jsonb_build_object('error', 'bad_input'); end if;
  if not exists (select 1 from auth.users where id = p_other) then return jsonb_build_object('error', 'not_found'); end if;
  insert into blocks (blocker, blocked) values (p_caller, p_other) on conflict do nothing;
  delete from friendships where least(requester, addressee) = least(p_caller, p_other) and greatest(requester, addressee) = greatest(p_caller, p_other);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fs_unblock(p_caller uuid, p_other uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from blocks where blocker = p_caller and blocked = p_other;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fs_report(p_caller uuid, p_other uuid, p_category text, p_details text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_other is null or p_other = p_caller or p_category not in ('spam', 'harassment', 'inappropriate_name', 'other') or char_length(coalesce(p_details, '')) > 500 then
    return jsonb_build_object('error', 'bad_input'); end if;
  if not exists (select 1 from auth.users where id = p_other) then return jsonb_build_object('error', 'not_found'); end if;
  if (select count(*) from reports where reporter = p_caller and created_at > now() - interval '1 day') >= 10 then
    return jsonb_build_object('error', 'rate_limit'); end if;
  insert into reports (reporter, reported, category, details) values (p_caller, p_other, p_category, coalesce(p_details, ''));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fs_publish_stats(p_caller uuid, p_level int, p_rank text, p_xp int, p_workouts int, p_records jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare p public_profiles%rowtype; r jsonb;
begin
  select * into p from public_profiles where id = p_caller;
  if not found then return jsonb_build_object('error', 'no_profile'); end if;
  if p_level is null or p_level not between 1 and 1000 or char_length(coalesce(p_rank, '')) > 40
     or p_xp is null or p_xp not between 0 and 10000000 or p_workouts is null or p_workouts not between 0 and 21 then
    return jsonb_build_object('error', 'bad_input'); end if;
  if p_records is not null then
    if jsonb_typeof(p_records) <> 'array' or jsonb_array_length(p_records) > 20 then return jsonb_build_object('error', 'bad_input'); end if;
    for r in select * from jsonb_array_elements(p_records) loop
      if jsonb_typeof(r->'name') <> 'string' or char_length(r->>'name') > 40 or jsonb_typeof(r->'value') <> 'number'
         or (r->>'value')::numeric not between 0 and 100000 or coalesce(r->>'unit', '') not in ('reps', 's') then
        return jsonb_build_object('error', 'bad_input'); end if;
    end loop;
  end if;
  update public_profiles set level = case when p.share_level then p_level end, rank = case when p.share_level then p_rank end, updated_at = now() where id = p_caller;
  insert into weekly_stats (user_id, week_start, xp, workouts, records)
  values (p_caller, fs_week_start(), case when p.share_xp then p_xp end, case when p.share_workouts then p_workouts end, case when p.share_records then p_records end)
  on conflict (user_id, week_start) do update set xp = excluded.xp, workouts = excluded.workouts, records = excluded.records, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fs_challenge_cap(p_kind text) returns int language sql immutable as $$
  select case p_kind when 'workouts' then 21 when 'sets' then 400 when 'habit_checkins' then 210 end $$;

create or replace function public.fs_challenge_create(p_caller uuid, p_kind text, p_friends uuid[])
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare c uuid; f uuid; n int := coalesce(array_length(p_friends, 1), 0);
begin
  if p_kind not in ('workouts', 'sets', 'habit_checkins') or n < 1 or n > 9 then return jsonb_build_object('error', 'bad_input'); end if;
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

create or replace function public.fs_challenge_leave(p_caller uuid, p_challenge uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from challenge_progress where challenge_id = p_challenge and user_id = p_caller;
  delete from challenge_participants where challenge_id = p_challenge and user_id = p_caller;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fs_challenge_progress(p_caller uuid, p_challenge uuid, p_value int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare ch challenges%rowtype;
begin
  select * into ch from challenges where id = p_challenge;
  if not found or not exists (select 1 from challenge_participants where challenge_id = p_challenge and user_id = p_caller) then
    return jsonb_build_object('error', 'not_found'); end if;
  if ch.week_start <> fs_week_start() then return jsonb_build_object('error', 'challenge_ended'); end if;
  if p_value is null or p_value < 0 or p_value > fs_challenge_cap(ch.kind) then return jsonb_build_object('error', 'bad_value'); end if;
  -- Writes the caller's own row and nothing else.
  insert into challenge_progress (challenge_id, user_id, value) values (p_challenge, p_caller, p_value)
  on conflict (challenge_id, user_id) do update set value = excluded.value, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fs_challenge_standings(p_caller uuid, p_challenge uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare ch challenges%rowtype; entries jsonb;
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
  return jsonb_build_object('ok', true, 'id', ch.id, 'kind', ch.kind, 'weekStart', ch.week_start, 'active', ch.week_start = fs_week_start(),
    'total', (select coalesce(sum((e->>'value')::int), 0) from jsonb_array_elements(entries) e), 'entries', entries);
end $$;

-- Supabase grants EXECUTE on new functions to everyone by default. These take a caller id as an argument,
-- so only the server (service_role, behind the JWT check in the Edge Function) may run them.
do $$
declare fn text;
begin
  foreach fn in array array[
    'fs_upsert_profile(uuid,text,text,int,boolean,boolean,boolean,boolean)', 'fs_send_request(uuid,text,text)', 'fs_respond(uuid,uuid,boolean)',
    'fs_remove(uuid,uuid)', 'fs_block(uuid,uuid)', 'fs_unblock(uuid,uuid)', 'fs_report(uuid,uuid,text,text)',
    'fs_publish_stats(uuid,int,text,int,int,jsonb)', 'fs_challenge_create(uuid,text,uuid[])', 'fs_challenge_leave(uuid,uuid)',
    'fs_challenge_progress(uuid,uuid,int)', 'fs_challenge_standings(uuid,uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
    execute format('grant execute on function public.%s to service_role', fn);
  end loop;
end $$;
