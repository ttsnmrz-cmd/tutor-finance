-- AI Lesson Studio mock pilot. Apply only to an approved non-production target.
begin;
create table if not exists public.ai_lesson_requests (
 teacher_id uuid not null references auth.users(id) on delete cascade,
 request_id uuid not null,
 created_at timestamptz not null default now(),
 model text not null,
 status text not null check (status in ('running','succeeded','failed')),
 reserved_micros integer not null check (reserved_micros > 0),
 charged_micros integer check (charged_micros >= 0),
 input_tokens integer check (input_tokens >= 0),
 output_tokens integer check (output_tokens >= 0),
 result jsonb,
 primary key (teacher_id, request_id)
);
alter table public.ai_lesson_requests enable row level security;
revoke all on public.ai_lesson_requests from public, anon, authenticated;
grant select on public.ai_lesson_requests to service_role;
create index if not exists ai_lesson_requests_month on public.ai_lesson_requests(teacher_id, created_at);

create or replace function public.reserve_ai_lesson(
 p_teacher uuid, p_request uuid, p_model text, p_reserve integer, p_budget integer
) returns text language plpgsql security definer set search_path='' as $$
declare used bigint;
begin
 if p_reserve is null or p_budget is null or p_reserve <= 0 or p_budget < 0 then raise exception 'Invalid budget'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_teacher::text,184));
 if exists(select 1 from public.ai_lesson_requests where teacher_id=p_teacher and request_id=p_request) then return 'existing'; end if;
 -- An interrupted call remains charged at the reserved amount.
 update public.ai_lesson_requests set status='failed',charged_micros=reserved_micros
 where teacher_id=p_teacher and status='running' and created_at<now()-interval '5 minutes';
 if exists(select 1 from public.ai_lesson_requests where teacher_id=p_teacher and status='running') then return 'busy'; end if;
 if (select count(*) from public.ai_lesson_requests where teacher_id=p_teacher and created_at>=now()-interval '24 hours')>=20 then return 'rate_limit'; end if;
 select coalesce(sum(coalesce(charged_micros,reserved_micros)),0) into used
 from public.ai_lesson_requests where teacher_id=p_teacher and created_at>=date_trunc('month',now(),'UTC');
 if used+p_reserve>p_budget then return 'budget'; end if;
 insert into public.ai_lesson_requests(teacher_id,request_id,model,status,reserved_micros)
 values(p_teacher,p_request,p_model,'running',p_reserve);
 return 'reserved';
end;
$$;

create or replace function public.settle_ai_lesson(
 p_teacher uuid, p_request uuid, p_status text, p_charge integer, p_input integer, p_output integer, p_result jsonb
) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('succeeded','failed') or (p_status='succeeded') is distinct from (p_result is not null) then raise exception 'Invalid settlement'; end if;
 update public.ai_lesson_requests
 set status=p_status,charged_micros=coalesce(p_charge,reserved_micros),input_tokens=p_input,output_tokens=p_output,result=p_result
 where teacher_id=p_teacher and request_id=p_request and status='running';
 return found;
end;
$$;
revoke all on function public.reserve_ai_lesson(uuid,uuid,text,integer,integer) from public, anon, authenticated;
revoke all on function public.settle_ai_lesson(uuid,uuid,text,integer,integer,integer,jsonb) from public, anon, authenticated;
grant execute on function public.reserve_ai_lesson(uuid,uuid,text,integer,integer) to service_role;
grant execute on function public.settle_ai_lesson(uuid,uuid,text,integer,integer,integer,jsonb) to service_role;
commit;
