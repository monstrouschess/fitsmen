-- 0003: weekly XP for the friends leaderboard. Re-runnable.
-- week_xp is stored only when the owner shares XP ("XP and leaderboard" switch); otherwise it is NULL and the
-- person does not appear on anyone's leaderboard. Reads are covered by the existing weekly_stats RLS policy
-- (yourself, or accepted friends who are not blocked).
alter table public.weekly_stats add column if not exists week_xp int;
do $$ begin
  alter table public.weekly_stats add constraint ws_week_xp_range check (week_xp is null or week_xp between 0 and 100000);
exception when duplicate_object then null; end $$;

drop function if exists public.fs_publish_stats(uuid, int, text, int, int, jsonb);
create or replace function public.fs_publish_stats(p_caller uuid, p_level int, p_rank text, p_xp int, p_workouts int, p_records jsonb, p_week_xp int default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare p public_profiles%rowtype; r jsonb;
begin
  select * into p from public_profiles where id = p_caller;
  if not found then return jsonb_build_object('error', 'no_profile'); end if;
  if p_level is null or p_level not between 1 and 1000 or char_length(coalesce(p_rank, '')) > 40
     or p_xp is null or p_xp not between 0 and 10000000 or p_workouts is null or p_workouts not between 0 and 21
     or (p_week_xp is not null and p_week_xp not between 0 and 100000) or (p_week_xp is not null and p_week_xp > p_xp) then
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
  insert into weekly_stats (user_id, week_start, xp, workouts, records, week_xp)
  values (p_caller, fs_week_start(), case when p.share_xp then p_xp end, case when p.share_workouts then p_workouts end,
          case when p.share_records then p_records end, case when p.share_xp then p_week_xp end)
  on conflict (user_id, week_start) do update set xp = excluded.xp, workouts = excluded.workouts, records = excluded.records, week_xp = excluded.week_xp, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.fs_publish_stats(uuid, int, text, int, int, jsonb, int) from public, anon, authenticated;
grant execute on function public.fs_publish_stats(uuid, int, text, int, int, jsonb, int) to service_role;

-- Turning XP sharing off also clears week_xp (fs_upsert_profile from 0002 clears xp; this keeps week_xp in step).
create or replace function public.fs_clear_hidden_week_xp() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not new.share_xp then update weekly_stats set week_xp = null where user_id = new.id and week_xp is not null; end if;
  return new;
end $$;
revoke all on function public.fs_clear_hidden_week_xp() from public, anon, authenticated;
drop trigger if exists pp_clear_week_xp on public.public_profiles;
create trigger pp_clear_week_xp after update of share_xp on public.public_profiles for each row execute function public.fs_clear_hidden_week_xp();
