-- Draft: apply to isolated staging only after reviewing live schema.
-- No backfill, no new cron, no production secrets in this file.
begin;
alter table public.students add column if not exists telegram_notify_homework boolean not null default false;
grant select(telegram_notify_homework),insert(telegram_notify_homework),update(telegram_notify_homework) on public.students to authenticated;

create schema if not exists pp_homework_notify;
revoke all on schema pp_homework_notify from public,anon,authenticated,service_role;

create table if not exists public.telegram_homework_events (
 id uuid primary key default gen_random_uuid(),
 assignment_id uuid not null references public.homework_assignments(id) on delete cascade,
 teacher_id uuid not null,
 student_id uuid not null,
 event_type text not null check(event_type in ('assigned','submitted','reviewed','returned')),
 event_at timestamptz not null,
 created_at timestamptz not null default now(),
 delivery_status text not null default 'pending' check(delivery_status in ('pending','claimed','sent','skipped','unknown')),
 claimed_at timestamptz,
 delivered_at timestamptz,
 reason text,
 request_id bigint,
 unique(assignment_id,event_type,event_at)
);
alter table public.telegram_homework_events enable row level security;
revoke all on public.telegram_homework_events from public,anon,authenticated,service_role;
grant select,update on public.telegram_homework_events to service_role;
create index if not exists telegram_homework_pending_idx on public.telegram_homework_events(created_at) where delivery_status='pending';

-- Internal only. Explicit Vault configuration is the dispatch switch.
create or replace function pp_homework_notify.dispatch(p_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare endpoint text; secret text; request bigint;
begin
 if not exists(select 1 from public.telegram_homework_events where id=p_id and delivery_status='pending' and created_at>now()-interval '1 day') then return; end if;
 select decrypted_secret into endpoint from vault.decrypted_secrets where name='pp_homework_notify_url';
 select decrypted_secret into secret from vault.decrypted_secrets where name='pp_homework_notify_secret';
 if endpoint is null or endpoint !~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/notify-homework$' or secret is null or length(secret)<32 then return; end if;
 select net.http_post(url=>endpoint,body=>jsonb_build_object('event_id',p_id),
  headers=>jsonb_build_object('Content-Type','application/json','x-homework-secret',secret),timeout_milliseconds=>15000) into request;
 update public.telegram_homework_events set request_id=request where id=p_id;
end $$;
revoke all on function pp_homework_notify.dispatch(uuid) from public,anon,authenticated,service_role;

create or replace function pp_homework_notify.capture()
returns trigger language plpgsql security definer set search_path='' as $$
declare event text; event_time timestamptz; event_id uuid; eligible boolean;
begin
 if new.unassigned_at is not null then return new; end if;
 if tg_op='INSERT' then
  if new.status<>'assigned' then return new; end if;
  event:='assigned';event_time:=new.assigned_at;
 else
  if new.status is not distinct from old.status then return new; end if;
  if new.status='submitted' and old.status in ('assigned','in_progress','returned') then event:='submitted';event_time:=new.submitted_at;
  elsif new.status in ('reviewed','returned') and old.status='submitted' then event:=new.status;event_time:=new.reviewed_at;
  else return new; end if;
 end if;
 if event_time is null or not public.platform_live_enabled(new.teacher_id) then return new; end if;
 select exists(select 1 from public.students s where s.id=new.student_id and s.teacher_id=new.teacher_id and not s.archived
 and (case when event='submitted' then exists(select 1 from public.profiles p where p.id=new.teacher_id and p.telegram_chat_id is not null)
 else s.telegram_notify_homework and s.telegram_chat_id is not null end)) into eligible;
 if not eligible then return new; end if;
 insert into public.telegram_homework_events(assignment_id,teacher_id,student_id,event_type,event_at)
 values(new.id,new.teacher_id,new.student_id,event,event_time) on conflict(assignment_id,event_type,event_at) do nothing returning id into event_id;
 if event_id is not null then
  begin
   perform pp_homework_notify.dispatch(event_id);
  exception when others then
   -- Keep durable pending event; notification transport must not fail the homework.
   raise warning 'Homework notification dispatch deferred (%).',sqlstate;
  end;
 end if;
 return new;
exception when others then
 -- Failure isolation: never block homework save/submit/review due to notifications.
 raise warning 'Homework notification capture failed (%).',sqlstate;
 return new;
end $$;
revoke all on function pp_homework_notify.capture() from public,anon,authenticated,service_role;
drop trigger if exists pp_homework_notify_event on public.homework_assignments;
create trigger pp_homework_notify_event after insert or update of status on public.homework_assignments
for each row execute function pp_homework_notify.capture();
notify pgrst,'reload schema';
commit;
