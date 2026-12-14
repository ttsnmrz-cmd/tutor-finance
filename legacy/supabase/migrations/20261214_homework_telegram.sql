begin;
alter table public.profiles add column homework_telegram text not null default 'auto'
  check (homework_telegram in ('off','auto','ru','en','pl'));

create schema if not exists homework_private;
revoke all on schema homework_private from public, anon, authenticated;
create table homework_private.delivery (
  singleton boolean primary key default true check(singleton),
  edge_origin text not null check(edge_origin ~ '^https://[a-z]{20}[.]supabase[.]co$'),
  web_origin text not null check(web_origin ~ '^https://[a-z0-9.-]+$'),
  only_teacher uuid, only_assignment uuid
);
-- A random single-use capability. Never expose via PostgREST or log request bodies.
create table homework_private.events (
  ticket uuid primary key default gen_random_uuid(),
  assignment uuid not null references public.homework_assignments(id) on delete cascade,
  teacher uuid not null, student uuid not null, status text not null,
  created_at timestamptz not null default now(),
  state text not null default 'pending'
);
revoke all on all tables in schema homework_private from public, anon, authenticated;

create function homework_private.enqueue() returns trigger
language plpgsql security definer set search_path='' as $$
declare endpoint text; event_id uuid;
begin
  select c.edge_origin into endpoint
  from homework_private.delivery c
  join public.profiles p on p.id=new.teacher_id
  join public.students s on s.id=new.student_id and s.teacher_id=p.id
  where (c.only_assignment is null or c.only_assignment=new.id)
    and (c.only_teacher is null or c.only_teacher=p.id)
    and p.telegram_chat_id>0 and p.homework_telegram<>'off' and not s.archived;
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
revoke all on function homework_private.enqueue() from public, anon, authenticated;
create trigger homework_telegram after update on public.homework_assignments
for each row when (
  new.teacher_id=old.teacher_id and new.student_id=old.student_id and new.unassigned_at is null and
  ((old.status='assigned' and new.status='in_progress') or
   (old.status in ('assigned','in_progress','returned') and new.status='submitted'))
) execute function homework_private.enqueue();
commit;
