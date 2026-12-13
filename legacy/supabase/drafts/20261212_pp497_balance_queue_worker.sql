-- #497 staging: install after capture, before enabling queue mode.
begin;
create table pp_balance_queue.worker_slot (
  singleton boolean primary key default true check(singleton),
  token uuid, held_until timestamptz,
  check((token is null)=(held_until is null))
);
insert into pp_balance_queue.worker_slot default values;
alter table pp_balance_queue.worker_slot enable row level security;
revoke all on pp_balance_queue.worker_slot from public, anon, authenticated, service_role;
alter table pp_balance_queue.delivery_attempts add column receipt_id uuid;

create or replace function pp_balance_queue.has_due_work()
returns boolean language sql stable security definer set search_path=pg_catalog
as $$
  select not exists(select from pp_balance_queue.worker_slot where held_until>statement_timestamp())
    and exists(select from pp_balance_queue.events
               where available_at<=statement_timestamp() and expires_at>statement_timestamp())
$$;

create function public.pp497_claim()
returns table(lesson_id bigint, version uuid, lease_token uuid)
language plpgsql security definer set search_path=pg_catalog
as $$
declare job record;
begin
  perform 1 from pp_balance_queue.worker_slot where singleton for update;
  if not pp_balance_queue.has_due_work() then return; end if;
  select * into job from pp_balance_queue.claim_next();
  if not found then return; end if;
  update pp_balance_queue.worker_slot set token=job.lease_token,
    held_until=statement_timestamp()+interval '2 minutes' where singleton;
  return query select job.lesson_id,job.version,job.lease_token;
end
$$;

create function public.pp497_finish(p_lesson_id bigint,p_version uuid,p_token uuid,p_retry boolean)
returns boolean language plpgsql security definer set search_path=pg_catalog
as $$
declare accepted boolean;
begin
  perform 1 from pp_balance_queue.worker_slot where singleton and token=p_token for update;
  if not found then return false; end if;
  accepted := pp_balance_queue.finish_attempt(p_lesson_id,p_version,p_token,
    case when p_retry then statement_timestamp()+interval '1 minute' end);
  update pp_balance_queue.worker_slot set token=null,held_until=null where singleton;
  return accepted;
end
$$;

create function public.pp497_begin_delivery(
  p_lesson_id bigint,p_version uuid,p_token uuid,p_student_id uuid,
  p_teacher_id uuid,p_recipient text,p_kind text,p_balance numeric,p_remaining integer
) returns uuid language plpgsql security definer set search_path=pg_catalog
as $$
declare attempt uuid; receipt uuid;
begin
  perform 1 from pp_balance_queue.events e
  where e.lesson_id=p_lesson_id and e.version=p_version and e.lease_token=p_token
    and e.lease_until>statement_timestamp() and e.expires_at>statement_timestamp()
  for update;
  if not found then raise exception 'Queue lease is stale' using errcode='40001'; end if;
  attempt := pp_balance_queue.begin_delivery(p_lesson_id,p_version,p_token,p_student_id,p_recipient);
  if attempt is null then return null; end if;
  -- The old worker also consults this unique receipt. Reserve it before
  -- crossing the network, so switching back cannot repeat an unknown send.
  insert into public.telegram_balance_notifications
    (lesson_id,student_id,teacher_id,recipient_type,notification_type,balance,remaining_lessons)
  values(p_lesson_id,p_student_id,p_teacher_id,p_recipient,p_kind,p_balance,p_remaining)
  on conflict (lesson_id,student_id,recipient_type) do nothing returning id into receipt;
  if receipt is null then
    delete from pp_balance_queue.delivery_attempts where attempt_token=attempt;
    return null;
  end if;
  update pp_balance_queue.delivery_attempts set receipt_id=receipt where attempt_token=attempt;
  return attempt;
end
$$;

create function public.pp497_resolve_delivery(p_attempt uuid,p_outcome text)
returns boolean language plpgsql security definer set search_path=pg_catalog
as $$
declare receipt uuid;
begin
  if not pp_balance_queue.resolve_delivery(p_attempt,p_outcome) then return false; end if;
  if p_outcome='rejected' then
    select receipt_id into receipt from pp_balance_queue.delivery_attempts where attempt_token=p_attempt;
    delete from public.telegram_balance_notifications where id=receipt;
  end if;
  return true;
end
$$;

create function public.pp497_complete_member(
  p_lesson_id bigint,p_version uuid,p_token uuid,p_student_id uuid,p_teacher_id uuid,
  p_state text,p_balance numeric
) returns boolean language plpgsql security definer set search_path=pg_catalog
as $$
begin
  perform 1 from pp_balance_queue.events e
  where e.lesson_id=p_lesson_id and e.version=p_version and e.lease_token=p_token
    and e.lease_until>statement_timestamp() and e.expires_at>statement_timestamp()
  for update;
  if not found then return false; end if;
  if p_state is not null then
    insert into public.telegram_student_balance_state(student_id,teacher_id,last_state,last_balance,updated_at)
    values(p_student_id,p_teacher_id,p_state,p_balance,statement_timestamp())
    on conflict(student_id,teacher_id) do update set
      last_state=excluded.last_state,last_balance=excluded.last_balance,updated_at=excluded.updated_at;
  end if;
  insert into public.telegram_balance_processed_events(lesson_id,student_id)
  values(p_lesson_id,p_student_id) on conflict(lesson_id,student_id) do nothing;
  return true;
end
$$;

revoke all on function public.pp497_claim(),public.pp497_finish(bigint,uuid,uuid,boolean),
  public.pp497_begin_delivery(bigint,uuid,uuid,uuid,uuid,text,text,numeric,integer),
  public.pp497_resolve_delivery(uuid,text),public.pp497_complete_member(bigint,uuid,uuid,uuid,uuid,text,numeric) from public,anon,authenticated;
grant execute on function public.pp497_claim(),public.pp497_finish(bigint,uuid,uuid,boolean),
  public.pp497_begin_delivery(bigint,uuid,uuid,uuid,uuid,text,text,numeric,integer),
  public.pp497_resolve_delivery(uuid,text),public.pp497_complete_member(bigint,uuid,uuid,uuid,uuid,text,numeric) to service_role;
notify pgrst,'reload schema';
commit;
