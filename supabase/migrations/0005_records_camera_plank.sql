-- 0005: records are camera-counted only, and Plank (seconds held) is a record. Re-runnable.
alter table public.records drop constraint if exists rec_exercise;
alter table public.records add constraint rec_exercise check (exercise in ('pushup', 'squat', 'situp', 'plank'));
alter table public.records drop constraint if exists rec_value;
alter table public.records add constraint rec_value check (value between 1 and case when exercise = 'plank' then 3600 else 500 end);
-- Hand-entered scores from the first test version are removed: only camera records count.
delete from public.records where source <> 'camera';
alter table public.records drop constraint if exists rec_source;
alter table public.records add constraint rec_source check (source = 'camera');

create or replace function public.fs_set_record(p_caller uuid, p_exercise text, p_value int, p_source text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare old int;
begin
  if not exists (select 1 from public_profiles where id = p_caller) then return jsonb_build_object('error', 'no_profile'); end if;
  if p_exercise is null or p_exercise not in ('pushup', 'squat', 'situp', 'plank') or p_value is null
     or p_value not between 1 and (case when p_exercise = 'plank' then 3600 else 500 end)
     or p_source is distinct from 'camera' then
    return jsonb_build_object('error', 'bad_input'); end if;
  select value into old from records where user_id = p_caller and exercise = p_exercise;
  if old is not null and old >= p_value then
    return jsonb_build_object('ok', true, 'improved', false, 'best', old);
  end if;
  insert into records (user_id, exercise, value, source, set_at) values (p_caller, p_exercise, p_value, 'camera', now())
  on conflict (user_id, exercise) do update set value = excluded.value, source = 'camera', set_at = excluded.set_at;
  return jsonb_build_object('ok', true, 'improved', true, 'best', p_value, 'previous', old);
end $$;
revoke all on function public.fs_set_record(uuid, text, int, text) from public, anon, authenticated;
grant execute on function public.fs_set_record(uuid, text, int, text) to service_role;
