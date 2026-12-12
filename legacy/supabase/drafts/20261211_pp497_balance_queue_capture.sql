-- #497 staging candidate. This transaction installs capture, not dispatch.
begin;
create schema pp_balance_queue;
revoke all on schema pp_balance_queue from public, anon, authenticated;

create table pp_balance_queue.events (
  lesson_id bigint primary key,
  version uuid not null default gen_random_uuid(),
  due_at timestamptz not null,
  expires_at timestamptz not null,
  retry_at timestamptz,
  lease_token uuid,
  lease_until timestamptz,
  available_at timestamptz generated always as
    (greatest(due_at, coalesce(retry_at, due_at), coalesce(lease_until, due_at))) stored,
  check ((lease_token is null) = (lease_until is null))
);
alter table pp_balance_queue.events enable row level security;
revoke all on pp_balance_queue.events from public, anon, authenticated, service_role;
create index balance_events_due on pp_balance_queue.events (available_at, lesson_id)
  include (expires_at);

-- Match the existing Edge conversion, including its four correction steps
-- for ambiguous or nonexistent wall-clock times. Offset choice matters at DST.
create function pp_balance_queue.lesson_due(p_date date,p_time text,p_zone text,p_duration integer)
returns timestamptz language plpgsql stable set search_path = pg_catalog
as $$
declare
  clock_text text := replace(left(coalesce(nullif(p_time,''),'11:00'),5),'.',':');
  zone_name text := coalesce(nullif(p_zone,''),'Europe/Minsk');
  target timestamp;
  guess timestamptz;
  correction interval;
begin
  if p_date is null or clock_text !~ '^[0-9]{0,2}:[0-9]{0,2}$' then
    return 'infinity';
  end if;
  target := p_date::timestamp
    + make_interval(hours => coalesce(nullif(split_part(clock_text,':',1),'')::int,0),
                     mins => coalesce(nullif(split_part(clock_text,':',2),'')::int,0));
  guess := target at time zone 'UTC';
  for i in 1..4 loop
    correction := target - date_trunc('minute',guess at time zone zone_name);
    exit when correction = interval '0';
    guess := guess + correction;
  end loop;
  return guess + make_interval(mins => greatest(1,coalesce(nullif(p_duration,0),60))) + interval '5 minutes';
exception when invalid_parameter_value then
  -- Keep the event visible for correction; never dispatch it early.
  return 'infinity';
end
$$;
create function pp_balance_queue.schedule_lesson(p_lesson_id bigint)
returns void
language plpgsql security definer set search_path = pg_catalog
as $$
declare
  lesson public.lessons%rowtype;
  due timestamptz;
  expiry timestamptz;
begin
  -- The source row serializes lessons and member changes for this key.
  select l.* into lesson from public.lessons l where l.id = p_lesson_id for no key update;
  if not found or lesson.status is null or lesson.status not in ('conducted', 'cancelled_charge') then
    delete from pp_balance_queue.events where lesson_id = p_lesson_id;
    return;
  end if;
  if lesson.date is null then
    delete from pp_balance_queue.events where lesson_id = p_lesson_id;
    return;
  end if;

  expiry := (lesson.date + 5)::timestamp at time zone 'UTC';
  if expiry <= statement_timestamp() then
    -- Retain an existing expired event for operator reconciliation.
    return;
  end if;

  due := pp_balance_queue.lesson_due(lesson.date,lesson.time,lesson.timezone,lesson.duration);

  if not exists (
    select 1
      from (
        select lesson.student_id as student_id, lesson.price as price where lesson.group_id is null
        union all
        select m.student_id, m.price from public.lesson_members m
         where m.lesson_id = p_lesson_id and lesson.group_id is not null
           and m.charged is distinct from false
           and m.attendance_status is distinct from 'cancelled_free'
      ) as members
     where members.student_id is not null
       and (members.price > 0 or (members.price is null and exists (
         select 1 from public.students s
         where s.id = members.student_id and s.teacher_id = lesson.teacher_id and s.price > 0
       )))
       and not exists (
         select 1 from public.telegram_balance_processed_events p
          where p.lesson_id = p_lesson_id and p.student_id = members.student_id
       )
  ) then
    delete from pp_balance_queue.events where lesson_id = p_lesson_id;
    return;
  end if;

  insert into pp_balance_queue.events (lesson_id, due_at, expires_at)
  values (p_lesson_id, due, expiry)
  on conflict (lesson_id) do update
    set version = excluded.version, due_at = excluded.due_at,
        expires_at = excluded.expires_at, retry_at = null,
        lease_token = null, lease_until = null;
end
$$;

create function pp_balance_queue.capture_lesson()
returns trigger language plpgsql security definer set search_path = pg_catalog
as $$
begin
  if tg_op = 'DELETE' then
    delete from pp_balance_queue.events where lesson_id = old.id;
  else
    perform pp_balance_queue.schedule_lesson(new.id);
  end if;
  return null;
end
$$;

create function pp_balance_queue.capture_member()
returns trigger language plpgsql security definer set search_path = pg_catalog
as $$
begin
  if tg_op = 'UPDATE' and old.lesson_id is distinct from new.lesson_id then
    perform pp_balance_queue.schedule_lesson(least(old.lesson_id, new.lesson_id));
    perform pp_balance_queue.schedule_lesson(greatest(old.lesson_id, new.lesson_id));
  elsif tg_op = 'DELETE' then
    perform pp_balance_queue.schedule_lesson(old.lesson_id);
  else
    perform pp_balance_queue.schedule_lesson(new.lesson_id);
  end if;
  return null;
end
$$;

create trigger pp_balance_queue_lesson_capture
after insert or delete or update of status, date, time, duration, timezone, student_id, group_id, teacher_id, price
on public.lessons for each row execute function pp_balance_queue.capture_lesson();
create trigger pp_balance_queue_member_capture
after insert or delete or update of lesson_id, student_id, price, charged, attendance_status
on public.lesson_members for each row execute function pp_balance_queue.capture_member();

-- A cabinet price edit can make old NULL-priced events eligible again.
create function pp_balance_queue.capture_student_price()
returns trigger language plpgsql security definer set search_path = pg_catalog
as $$
declare item record;
begin
  if old.price is not distinct from new.price then return null; end if;
  for item in
    select l.id from public.lessons l
    where l.teacher_id = new.teacher_id
      and l.status in ('conducted', 'cancelled_charge')
      and l.date between (statement_timestamp() at time zone 'UTC')::date - 4
                     and (statement_timestamp() at time zone 'UTC')::date + 1
      and (
        (l.group_id is null and l.student_id = new.id and l.price is null)
        or (l.group_id is not null and exists (
          select 1 from public.lesson_members m
          where m.lesson_id = l.id and m.student_id = new.id and m.price is null
            and m.charged is distinct from false
            and m.attendance_status is distinct from 'cancelled_free'
        ))
      )
    order by l.id
  loop
    perform pp_balance_queue.schedule_lesson(item.id);
  end loop;
  return null;
end
$$;

create trigger pp_balance_queue_student_price_capture
after update of price on public.students for each row
execute function pp_balance_queue.capture_student_price();

-- Read-only operator view. Expired and invalid-schedule rows cannot be claimed.
create view pp_balance_queue.event_status as
select lesson_id, version, due_at, expires_at, retry_at, lease_until,
  case when expires_at <= statement_timestamp() then 'expired'
       when due_at = 'infinity'::timestamptz then 'invalid_schedule'
       when lease_until > statement_timestamp() then 'leased'
       when available_at > statement_timestamp() then 'waiting'
       else 'ready'
  end as status
from pp_balance_queue.events;
revoke all on pp_balance_queue.event_status from public, anon, authenticated, service_role;

-- Bounded, one-time backfill. The capture triggers remain active across
-- cutover. Recheck processed receipts again on every worker attempt.
do $$
declare item record;
begin
  for item in
    select l.id from public.lessons l
    where l.status in ('conducted', 'cancelled_charge')
      and l.date between (statement_timestamp() at time zone 'UTC')::date - 4
                     and (statement_timestamp() at time zone 'UTC')::date + 1
    order by l.id
  loop
    perform pp_balance_queue.schedule_lesson(item.id);
  end loop;
end
$$;

create function pp_balance_queue.has_due_work()
returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select exists (
    select 1 from pp_balance_queue.events
    where available_at <= statement_timestamp() and expires_at > statement_timestamp()
  )
$$;

-- Cron owner supplies the reviewed Edge enqueue statement. The statement runs
-- with the caller's own privileges; no credential is stored here.
create function pp_balance_queue.dispatch_due(p_command text)
returns boolean language plpgsql security invoker set search_path = pg_catalog
as $$
begin
  if not pg_try_advisory_xact_lock(416,497) or not pp_balance_queue.has_due_work() then
    return false;
  end if;
  execute p_command;
  return true;
end
$$;

create function pp_balance_queue.claim_next()
returns table (lesson_id bigint, version uuid, lease_token uuid)
language sql security definer set search_path = pg_catalog
as $$
  with candidate as (
    select e.lesson_id from pp_balance_queue.events e
    where e.available_at <= statement_timestamp() and e.expires_at > statement_timestamp()
    order by e.available_at, e.lesson_id
    limit 1 for update skip locked
  )
  update pp_balance_queue.events e
     set lease_token = gen_random_uuid(), lease_until = statement_timestamp() + interval '2 minutes'
    from candidate c where c.lesson_id = e.lesson_id
  returning e.lesson_id, e.version, e.lease_token
$$;

create function pp_balance_queue.finish_attempt(
  p_lesson_id bigint, p_version uuid, p_token uuid, p_retry_at timestamptz default null
)
returns boolean
language plpgsql security definer set search_path = pg_catalog
as $$
begin
  if p_retry_at is null then
    delete from pp_balance_queue.events
    where lesson_id = p_lesson_id and version = p_version and lease_token = p_token
      and lease_until > statement_timestamp();
  else
    update pp_balance_queue.events set
      retry_at = greatest(p_retry_at, statement_timestamp() + interval '1 minute'),
      lease_token = null, lease_until = null
    where lesson_id = p_lesson_id and version = p_version and lease_token = p_token
      and lease_until > statement_timestamp();
  end if;
  return found;
end
$$;

-- This journal survives re-capture of the source lesson. A process that
-- disappears after reserving a recipient leaves an unknown outcome.
create table pp_balance_queue.delivery_attempts (
  lesson_id bigint not null,
  student_id uuid not null,
  recipient_type text not null check (recipient_type in ('student','teacher')),
  attempt_token uuid not null unique,
  started_at timestamptz not null default statement_timestamp(),
  state text not null check (state in ('unknown','confirmed','rejected')),
  resolved_at timestamptz,
  primary key (lesson_id,student_id,recipient_type)
);
alter table pp_balance_queue.delivery_attempts enable row level security;
revoke all on pp_balance_queue.delivery_attempts from public, anon, authenticated, service_role;

create function pp_balance_queue.begin_delivery(
  p_lesson_id bigint, p_version uuid, p_lease_token uuid, p_student_id uuid, p_recipient_type text
) returns uuid language plpgsql security definer set search_path = pg_catalog
as $$
declare token uuid;
begin
  perform 1 from pp_balance_queue.events e
  where e.lesson_id=p_lesson_id and e.version=p_version and e.lease_token=p_lease_token
    and e.lease_until>statement_timestamp() and e.expires_at>statement_timestamp()
  for update;
  if not found or exists(
    select 1 from public.telegram_balance_notifications n
    where n.lesson_id=p_lesson_id and n.student_id=p_student_id and n.recipient_type=p_recipient_type
  ) then return null; end if;
  insert into pp_balance_queue.delivery_attempts as a
    (lesson_id,student_id,recipient_type,attempt_token,state)
  values(p_lesson_id,p_student_id,p_recipient_type,gen_random_uuid(),'unknown')
  on conflict (lesson_id,student_id,recipient_type) do update
    set attempt_token=excluded.attempt_token,started_at=statement_timestamp(),
        state='unknown',resolved_at=null
    where a.state='rejected'
  returning attempt_token into token;
  return token;
end
$$;

-- An acknowledgement belongs to the attempt, even if a source edit advanced
-- the event version. Only a known rejection may be retried automatically.
create function pp_balance_queue.resolve_delivery(p_attempt uuid,p_outcome text)
returns boolean language plpgsql security definer set search_path = pg_catalog
as $$
begin
  if p_outcome not in ('confirmed','rejected') or p_outcome is null then
    raise exception 'Unsupported delivery outcome';
  end if;
  update pp_balance_queue.delivery_attempts set state=p_outcome,resolved_at=statement_timestamp()
  where attempt_token=p_attempt and state='unknown';
  return found;
end
$$;

revoke all on all functions in schema pp_balance_queue from public, anon, authenticated, service_role;
commit;
