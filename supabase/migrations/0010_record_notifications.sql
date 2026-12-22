-- 0010: tell friends when someone sets a new record. Re-runnable.
-- Records are already shared with accepted friends (0004). A friend whose own record was just beaten is skipped here:
-- their phone already says "Your record got beaten" (beatenWatch), so they do not get two alerts for one record.
alter table public.notifications drop constraint if exists no_kind;
alter table public.notifications add constraint no_kind
  check (kind in ('request', 'accepted', 'nudge', 'cheer', 'duel', 'duel_beaten', 'challenge', 'record'));

create or replace function public.fs_record_label(p_value int, p_exercise text) returns text
language sql immutable as $$
  select case p_exercise when 'pushup' then p_value || ' push-ups' when 'squat' then p_value || ' squats'
    when 'situp' then p_value || ' sit-ups' when 'plank' then p_value || ' s plank' else p_value::text end $$;

create or replace function public.fs_tg_records() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare f uuid;
begin
  if tg_op = 'UPDATE' and new.value <= old.value then return new; end if;
  for f in
    select case when requester = new.user_id then addressee else requester end from friendships
    where status = 'accepted' and new.user_id in (requester, addressee)
  loop
    -- Skip friends whose own record for this exercise is now beaten (they get "Your record got beaten" instead).
    if exists (select 1 from records r where r.user_id = f and r.exercise = new.exercise and r.value < new.value) then continue; end if;
    perform fs_notify(f, 'record', new.user_id, fs_name(new.user_id) || ' set a new record: ' || fs_record_label(new.value, new.exercise) || ' 🏆');
  end loop;
  return new;
end $$;
drop trigger if exists records_notify on public.records;
create trigger records_notify after insert or update of value on public.records for each row execute function public.fs_tg_records();
