begin;
-- Serialize enqueue with changes to the enabled delivery configuration.
create or replace function homework_private.enqueue() returns trigger
language plpgsql security definer set search_path='' as $$
declare endpoint text; event_id uuid;
begin
  select c.edge_origin into endpoint
  from homework_private.delivery c
  join public.profiles p on p.id=new.teacher_id
  join public.students s on s.id=new.student_id and s.teacher_id=p.id
  where (c.only_assignment is null or c.only_assignment=new.id)
    and (c.only_teacher is null or c.only_teacher=p.id)
    and p.telegram_chat_id>0 and p.homework_telegram<>'off' and not s.archived
  for share of c;
  if endpoint is null then return new; end if;
  insert into homework_private.events(assignment,teacher,student,status)
  values(new.id,new.teacher_id,new.student_id,new.status) returning ticket into event_id;
  perform net.http_post(url=>endpoint||'/functions/v1/notify-homework',
    body=>jsonb_build_object('ticket',event_id),timeout_milliseconds=>30000);
  return new;
exception when others then
  raise warning 'Homework enqueue failed (%)',sqlstate;
  return new;
end $$;

create function homework_private.invalidate_pending() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update homework_private.events set state='cancelled' where state='pending';
  return null;
end $$;
revoke all on function homework_private.invalidate_pending() from public, anon, authenticated;
create trigger homework_delivery_invalidate
after update or delete on homework_private.delivery
for each row execute function homework_private.invalidate_pending();
create trigger homework_delivery_reset
before truncate on homework_private.delivery
for each statement execute function homework_private.invalidate_pending();
-- Also invalidate tickets accumulated before this migration.
update homework_private.events set state='cancelled' where state='pending';
commit;
