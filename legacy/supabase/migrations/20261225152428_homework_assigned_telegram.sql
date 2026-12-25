begin;
-- Opt in per student. Existing teachers' notifications are unchanged.
alter table public.students add column telegram_notify_homework boolean not null default false;
-- Independent rollout control; do not activate student delivery in the migration.
alter table homework_private.delivery add column student_assignment_enabled boolean not null default false;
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
    and not s.archived
    and ((tg_op='INSERT' and c.student_assignment_enabled
          and s.telegram_chat_id>0 and s.telegram_notify_homework)
      or (tg_op='UPDATE' and p.telegram_chat_id>0 and p.homework_telegram<>'off'))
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

create trigger homework_telegram_assignment after insert on public.homework_assignments
for each row when (new.status='assigned' and new.unassigned_at is null)
execute function homework_private.enqueue();

notify pgrst,'reload schema';
commit;
