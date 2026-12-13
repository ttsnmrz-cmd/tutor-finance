create table public.students(id uuid primary key, teacher_id uuid not null, price numeric);
insert into public.students values
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000099',20),
 ('00000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000099',20);

create table public.lessons (
 id bigint primary key, student_id uuid, group_id bigint, teacher_id uuid default '00000000-0000-0000-0000-000000000099',
 date date, time text, duration int, timezone text, status text, price numeric
);
create table public.lesson_members (
 lesson_id bigint references public.lessons(id) on delete cascade, student_id uuid,
 price numeric, charged boolean, attendance_status text
);
create table public.telegram_balance_notifications (
 id uuid default gen_random_uuid(), lesson_id bigint, student_id uuid, teacher_id uuid,
 recipient_type text, notification_type text, balance numeric, remaining_lessons integer, primary key(lesson_id,student_id,recipient_type)
);
create table public.telegram_balance_processed_events (
 lesson_id bigint, student_id uuid, primary key (lesson_id,student_id)
);
insert into public.lessons (id,student_id,date,status,price)
values
 (1,'00000000-0000-0000-0000-000000000001',current_date - 1,'conducted',20),
 (2,'00000000-0000-0000-0000-000000000001',current_date - 1,'conducted',20),
 (3,'00000000-0000-0000-0000-000000000001',current_date - 6,'conducted',20),
 (4,'00000000-0000-0000-0000-000000000001',current_date - 1,'pending',20);
insert into public.telegram_balance_processed_events
values (2,'00000000-0000-0000-0000-000000000001');
\ir ../drafts/20261211_pp497_balance_queue_capture.sql
do $$
declare first_claim record; renewed record; current_claim record;
begin
 if (select array_agg(lesson_id order by lesson_id) from pp_balance_queue.events) <> array[1::bigint]
    or (select count(*) from pp_balance_queue.events) <> 1 then
   raise exception 'Unexpected bounded backfill';
 end if;
 if has_schema_privilege('anon','pp_balance_queue','usage')
   or has_schema_privilege('authenticated','pp_balance_queue','usage')
   or has_function_privilege('service_role','pp_balance_queue.claim_next()','execute') then
   raise exception 'Unexpected API access';
 end if;
 select * into first_claim from pp_balance_queue.claim_next();
 if first_claim.lesson_id is distinct from 1::bigint or pp_balance_queue.has_due_work() then
   raise exception 'Lease did not suppress due work';
 end if;
 update public.lessons set price = 30 where id = 1;
 if pp_balance_queue.finish_attempt(1,first_claim.version,first_claim.lease_token) then
   raise exception 'Stale completion accepted';
 end if;
 select * into renewed from pp_balance_queue.claim_next();
 update pp_balance_queue.events set lease_until = statement_timestamp() - interval '1 second'
 where lesson_id = 1;
 select * into current_claim from pp_balance_queue.claim_next();
 if current_claim.lease_token is null or current_claim.lease_token = renewed.lease_token then
   raise exception 'Expired lease not recovered';
 end if;
 if not pp_balance_queue.finish_attempt(1,current_claim.version,current_claim.lease_token) then
   raise exception 'Current completion rejected';
 end if;
end
$$;

begin;
update public.lessons set status = 'conducted' where id = 4;
do $$ begin
 if not pp_balance_queue.has_due_work() then raise exception 'No transactional capture'; end if;
end $$;
rollback;
do $$ begin
 if pp_balance_queue.has_due_work() then raise exception 'Capture survived transaction rollback'; end if;
end $$;

insert into public.lessons(id,group_id,date,status) values (5,500,current_date - 1,'conducted');
insert into public.lesson_members values (5,'00000000-0000-0000-0000-000000000005',null,true,null);
do $$ begin
 if not exists (select 1 from pp_balance_queue.events where lesson_id=5)
 then raise exception 'Group event missing'; end if;
end $$;
update public.lesson_members set attendance_status='cancelled_free' where lesson_id=5;
do $$ begin
 if pp_balance_queue.has_due_work() then raise exception 'Cancelled member left due event'; end if;
end $$;


-- Fixed legacy-clock vectors cover defaults, midnight and both DST directions.
do $$
begin
 if pp_balance_queue.lesson_due('2026-03-29','02:30','Europe/Berlin',30) <> '2026-03-29 02:05Z'::timestamptz
 or pp_balance_queue.lesson_due('2026-10-25','02:30','Europe/Berlin',30) <> '2026-10-25 02:05Z'::timestamptz
 or pp_balance_queue.lesson_due('2026-01-01','23.55','UTC',10) <> '2026-01-02 00:10Z'::timestamptz
 or pp_balance_queue.lesson_due('2026-01-01',null,null,0) <> '2026-01-01 09:05Z'::timestamptz
 or pp_balance_queue.lesson_due('2026-01-01','11:00','Invalid/Zone',60) <> 'infinity'::timestamptz
 then raise exception 'Lesson due mismatch'; end if;
end $$;

insert into public.lessons (id,student_id,date,time,timezone,status,price)
values(6,'00000000-0000-0000-0000-000000000001',current_date + 1,'22:00','UTC','conducted',0);
do $$ begin
 if exists(select from pp_balance_queue.events where lesson_id=6) then raise exception 'Zero price entered queue'; end if;
 update public.lessons set price=-1 where id=6;
 if exists(select from pp_balance_queue.events where lesson_id=6) then raise exception 'Negative price entered queue'; end if;
 update public.lessons set price=null where id=6;
 if not exists(select from pp_balance_queue.events where lesson_id=6) or pp_balance_queue.has_due_work()
 then raise exception 'NULL fallback or future gate failed'; end if;
 update public.lessons set price=20,date=current_date-1 where id=6;
 if not pp_balance_queue.has_due_work() then raise exception 'Corrected price/date not due'; end if;
 delete from public.lessons where id=6;
end $$;
insert into public.lessons(id,student_id,date,status)
values (8,'00000000-0000-0000-0000-000000000001',current_date-1,'conducted');
do $$
begin
  update public.students set price=0 where id='00000000-0000-0000-0000-000000000001';
  if exists(select from pp_balance_queue.events where lesson_id=8) then
    raise exception 'Nonpositive fallback was queued';
  end if;
  update public.students set price=25 where id='00000000-0000-0000-0000-000000000001';
  if not exists(select from pp_balance_queue.event_status where lesson_id=8 and status='ready') then
    raise exception 'Corrected student price was not captured';
  end if;
  update pp_balance_queue.events set expires_at=statement_timestamp()-interval '1 second' where lesson_id=8;
  if not exists(select from pp_balance_queue.event_status where lesson_id=8 and status='expired')
     or pp_balance_queue.has_due_work() then raise exception 'Expired row is not observable or can dispatch'; end if;
end $$;

-- Count enqueue calls, with no network or credentials in the fixture.
create table public.dispatch_probe(calls integer);
do $$
declare command text := 'insert into public.dispatch_probe values (1)';
begin
 if pp_balance_queue.dispatch_due(command) then raise exception 'Expired-only tick enqueued'; end if;
 insert into public.lessons (id,student_id,date,time,timezone,status,price)
 values(10,'00000000-0000-0000-0000-000000000001',current_date+1,'23:00','UTC','conducted',20);
 if pp_balance_queue.dispatch_due(command) then raise exception 'Future-only tick enqueued'; end if;
 update public.lessons set date=current_date-1 where id=10;
 if not pp_balance_queue.dispatch_due(command) then raise exception 'Ready tick did not enqueue'; end if;
 perform pp_balance_queue.claim_next();
 if pp_balance_queue.dispatch_due(command) then raise exception 'Leased-only tick enqueued'; end if;
 update pp_balance_queue.events set lease_until=statement_timestamp()-interval '1 second' where lesson_id=10;
 if not pp_balance_queue.dispatch_due(command) then raise exception 'Expired lease did not wake dispatcher'; end if;
 if (select count(*) from public.dispatch_probe) <> 2 then raise exception 'Wrong enqueue count'; end if;
 if has_function_privilege('service_role','pp_balance_queue.dispatch_due(text)','execute')
 or has_function_privilege('anon','pp_balance_queue.dispatch_due(text)','execute') then raise exception 'Dispatcher exposed to API'; end if;
end $$;

do $$
declare
  student constant uuid := '00000000-0000-0000-0000-000000000001';
  lease record;
  student_attempt uuid;
  teacher_attempt uuid;
  retry_attempt uuid;
begin
  select * into lease from pp_balance_queue.claim_next();
  student_attempt := pp_balance_queue.begin_delivery(10,lease.version,lease.lease_token,student,'student');
  teacher_attempt := pp_balance_queue.begin_delivery(10,lease.version,lease.lease_token,student,'teacher');
  if student_attempt is null or teacher_attempt is null then raise exception 'Missing per-recipient reservation'; end if;
  if not pp_balance_queue.resolve_delivery(teacher_attempt,'rejected') then raise exception 'Cannot mark known rejection'; end if;
  update pp_balance_queue.events set lease_until=statement_timestamp()-interval '1 second' where lesson_id=10;
  select * into lease from pp_balance_queue.claim_next();
  if pp_balance_queue.begin_delivery(10,lease.version,lease.lease_token,student,'student') is not null then
    raise exception 'Ambiguous send was retried';
  end if;
  retry_attempt := pp_balance_queue.begin_delivery(10,lease.version,lease.lease_token,student,'teacher');
  if retry_attempt is null or retry_attempt=teacher_attempt
     or pp_balance_queue.resolve_delivery(teacher_attempt,'confirmed') then raise exception 'Retry attempt not fenced'; end if;
  if not pp_balance_queue.resolve_delivery(student_attempt,'confirmed')
     or not pp_balance_queue.resolve_delivery(retry_attempt,'confirmed') then raise exception 'Cannot acknowledge current attempts'; end if;
  if pp_balance_queue.begin_delivery(10,lease.version,lease.lease_token,student,'teacher') is not null then
    raise exception 'Confirmed send was retried';
  end if;
end $$;

\if :{?test_cron}
create extension pg_cron;
delete from public.lessons where id=10;
truncate public.dispatch_probe;
select cron.schedule('pp497-isolated-test','1 second',
  $$select pp_balance_queue.dispatch_due('insert into public.dispatch_probe values (1)')$$);
select pg_sleep(4.2);
do $$ begin
  if (select count(*) from cron.job_run_details where status='succeeded') < 2
     or exists(select from public.dispatch_probe)
  then raise exception 'Cron did not run clean empty ticks'; end if;
end $$;
insert into public.lessons (id,student_id,date,status,price)
values(11,'00000000-0000-0000-0000-000000000001',current_date-1,'conducted',20);
select pg_sleep(2.2);
select cron.unschedule('pp497-isolated-test');
do $$ begin
  if not exists(select from public.dispatch_probe)
  then raise exception 'Cron did not dispatch ready work'; end if;
end $$;
select count(*) filter(where status='succeeded') as cron_successful_ticks,
       (select count(*) from public.dispatch_probe) as enqueue_count
from cron.job_run_details;
delete from public.lessons where id=11;
\endif

create table public.telegram_student_balance_state (
 student_id uuid,teacher_id uuid,last_state text,last_balance numeric,updated_at timestamptz,
 primary key(student_id,teacher_id)
);
\ir ../drafts/20261212_pp497_balance_queue_worker.sql
do $$
declare
  student constant uuid := '00000000-0000-0000-0000-000000000001';
  teacher constant uuid := '00000000-0000-0000-0000-000000000099';
  job record;
  student_attempt uuid;
  teacher_attempt uuid;
begin
  insert into public.lessons (id,student_id,date,status,price)
  values(12,student,current_date-1,'conducted',20),(13,student,current_date-1,'conducted',20);
  select * into job from public.pp497_claim();
  if not found or job.lesson_id not in (12,13) then raise exception 'Queue claim failed'; end if;
  if exists(select from public.pp497_claim()) or pp_balance_queue.has_due_work() then
    raise exception 'Parallel worker not blocked';
  end if;
  student_attempt := public.pp497_begin_delivery(job.lesson_id,job.version,job.lease_token,student,teacher,'student','empty',0,0);
  teacher_attempt := public.pp497_begin_delivery(job.lesson_id,job.version,job.lease_token,student,teacher,'teacher','empty',0,0);
  if student_attempt is null or teacher_attempt is null then raise exception 'Reservation failed'; end if;
  if not public.pp497_resolve_delivery(teacher_attempt,'rejected') then raise exception 'Known reject not recorded'; end if;
  if (select count(*) from public.telegram_balance_notifications where lesson_id=job.lesson_id) <> 1
     or not exists(select from public.telegram_balance_notifications where lesson_id=job.lesson_id and recipient_type='student')
  then raise exception 'Legacy rollback receipt invariant failed'; end if;
  if public.pp497_begin_delivery(job.lesson_id,job.version,job.lease_token,student,teacher,'student','empty',0,0) is not null then
    raise exception 'Unknown send was re-reserved';
  end if;
  if not public.pp497_complete_member(job.lesson_id,job.version,job.lease_token,student,teacher,'empty:0',0)
    then raise exception 'Member state not recorded'; end if;
  if not public.pp497_finish(job.lesson_id,job.version,job.lease_token,false)
    then raise exception 'Worker slot not released'; end if;
  if not pp_balance_queue.has_due_work() then raise exception 'Second event did not wake'; end if;
  if has_function_privilege('anon','public.pp497_claim()','execute') then raise exception 'Worker API exposed'; end if;
end $$;
drop function public.pp497_claim(),public.pp497_finish(bigint,uuid,uuid,boolean),
  public.pp497_begin_delivery(bigint,uuid,uuid,uuid,uuid,text,text,numeric,integer),
  public.pp497_resolve_delivery(uuid,text),public.pp497_complete_member(bigint,uuid,uuid,uuid,uuid,text,numeric);
-- Keep the original receipt and the receipt bridged from the queue.
delete from public.telegram_balance_processed_events where lesson_id in (12,13);

-- Removing capture must leave shipped receipts intact.
drop trigger pp_balance_queue_student_price_capture on public.students;
drop trigger pp_balance_queue_member_capture on public.lesson_members;
drop trigger pp_balance_queue_lesson_capture on public.lessons;
drop schema pp_balance_queue cascade;
do $$ begin
 if (select count(*) from public.telegram_balance_processed_events) <> 1
 then raise exception 'Rollback changed receipts'; end if;
 if not exists(select from public.telegram_balance_notifications where lesson_id in (12,13) and recipient_type='student')
 then raise exception 'Rollback removed unknown delivery protection'; end if;
end $$;
