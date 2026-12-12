create table public.lessons (
 id bigint primary key, student_id uuid, group_id bigint, teacher_id uuid,
 date date, time text, duration int, timezone text, status text, price numeric
);
create table public.lesson_members (
 lesson_id bigint references public.lessons(id) on delete cascade, student_id uuid,
 price numeric, charged boolean, attendance_status text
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
-- Removing capture must leave shipped receipts intact.
drop trigger pp_balance_queue_member_capture on public.lesson_members;
drop trigger pp_balance_queue_lesson_capture on public.lessons;
drop schema pp_balance_queue cascade;
do $$ begin
 if (select count(*) from public.telegram_balance_processed_events) <> 1
 then raise exception 'Rollback changed receipts'; end if;
end $$;
