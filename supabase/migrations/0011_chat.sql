-- 0011: private one-to-one chat between accepted friends. Re-runnable.
-- Text only. Only the two people can read a chat, and only while they are friends and neither has blocked the other.
-- Phones can only read; sending, marking as read, deleting and reporting go through the friends function.
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  body text not null,
  client_id uuid not null,                       -- made by the phone, so a retry after a lost answer never sends twice
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint ms_not_self check (from_user <> to_user),
  constraint ms_body check (char_length(body) between 1 and 500),
  constraint ms_once unique (from_user, client_id)
);
create index if not exists messages_pair on public.messages (least(from_user, to_user), greatest(from_user, to_user), id desc);
create index if not exists messages_unread on public.messages (to_user) where read_at is null;
create index if not exists messages_sent on public.messages (from_user, created_at desc);
alter table public.messages enable row level security;
drop policy if exists ms_read on public.messages;
create policy ms_read on public.messages for select to authenticated using (
  (from_user = auth.uid() and private.friend_of_me(to_user) and not private.blocked_with_me(to_user))
  or (to_user = auth.uid() and private.friend_of_me(from_user) and not private.blocked_with_me(from_user)));
revoke insert, update, delete, truncate on public.messages from anon, authenticated;
revoke all on public.messages from anon;
grant select on public.messages to authenticated;

-- The newest message of each chat (for the chat list). security_invoker: the reader's own row rules apply.
create or replace view public.chat_heads with (security_invoker = true) as
  select distinct on (least(from_user, to_user), greatest(from_user, to_user)) id, from_user, to_user, body, created_at, read_at
  from public.messages order by least(from_user, to_user), greatest(from_user, to_user), id desc;
revoke all on public.chat_heads from public, anon, authenticated;
grant select on public.chat_heads to authenticated;

create or replace function public.fs_message_send(p_caller uuid, p_friend uuid, p_body text, p_client uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare b text := btrim(coalesce(p_body, ''), E' \t\r\n'); m messages%rowtype;
begin
  if p_friend is null or p_friend = p_caller or p_client is null or char_length(b) not between 1 and 500 then return jsonb_build_object('error', 'bad_input'); end if;
  if not exists (select 1 from friendships where status = 'accepted' and ((requester = p_caller and addressee = p_friend) or (requester = p_friend and addressee = p_caller)))
     or exists (select 1 from blocks where (blocker = p_caller and blocked = p_friend) or (blocker = p_friend and blocked = p_caller)) then
    return jsonb_build_object('error', 'chat_closed'); end if;
  select * into m from messages where from_user = p_caller and client_id = p_client;
  if not found then
    if (select count(*) from messages where from_user = p_caller and created_at > now() - interval '1 minute') >= 20
       or (select count(*) from messages where from_user = p_caller and created_at > now() - interval '1 day') >= 1000 then
      return jsonb_build_object('error', 'slow_down'); end if;
    insert into messages (from_user, to_user, body, client_id) values (p_caller, p_friend, b, p_client) on conflict do nothing;
    select * into m from messages where from_user = p_caller and client_id = p_client;
  end if;
  return jsonb_build_object('ok', true, 'id', m.id, 'at', m.created_at);
end $$;

-- Marks what the friend sent, up to the newest message on the reader's screen.
create or replace function public.fs_messages_read(p_caller uuid, p_friend uuid, p_upto bigint)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_friend is null or p_upto is null then return jsonb_build_object('error', 'bad_input'); end if;
  update messages set read_at = now() where to_user = p_caller and from_user = p_friend and id <= p_upto and read_at is null;
  return jsonb_build_object('ok', true);
end $$;

-- Deletes the caller's own message for both people.
create or replace function public.fs_message_delete(p_caller uuid, p_message bigint)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from messages where id = p_message and from_user = p_caller;
  if not found then return jsonb_build_object('error', 'message_gone'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Reports a message the caller received. The text is copied from the database, so it cannot be made up,
-- and it stays in the report even if the sender deletes the message afterwards.
create or replace function public.fs_message_report(p_caller uuid, p_message bigint, p_category text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare m messages%rowtype;
begin
  select * into m from messages where id = p_message and to_user = p_caller;
  if not found then return jsonb_build_object('error', 'message_gone'); end if;
  return fs_report(p_caller, m.from_user, p_category, left('Chat message: ' || m.body, 500));
end $$;

do $$
declare fn text;
begin
  foreach fn in array array['fs_message_send(uuid,uuid,text,uuid)', 'fs_messages_read(uuid,uuid,bigint)', 'fs_message_delete(uuid,bigint)', 'fs_message_report(uuid,bigint,text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
    execute format('grant execute on function public.%s to service_role', fn);
  end loop;
end $$;
