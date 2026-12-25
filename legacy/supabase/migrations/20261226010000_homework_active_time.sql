begin;
-- NULL identifies pre-rollout assignments permanently. Only new rows start at zero.
alter table public.homework_assignments add column active_ms bigint;
alter table public.homework_assignments alter column active_ms set default 0;

-- Keep timestamps out of the teacher-facing API. PostgreSQL coalesces overlaps
-- and adjacent intervals, including retries and simultaneous tabs/devices.
create schema if not exists homework_private;
create table homework_private.activity (
 assignment_id uuid primary key references public.homework_assignments(id) on delete cascade,
 spans int8multirange not null
);
revoke all on homework_private.activity from public, anon, authenticated;

-- The additional required parameter disambiguates this overload in PostgREST.
-- NULL answers mean a time-only checkpoint, never an answer/status transition.
create function public.save_public_student_homework(
 p_student_id uuid,p_assignment_id uuid,p_answers jsonb,p_submit boolean,p_active_ranges jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 h public.homework_assignments%rowtype;
 result jsonb;
 incoming int8multirange;
 merged int8multirange;
 earliest bigint;
 latest bigint;
begin
 select a.* into h from public.homework_assignments a
 join public.students s on s.id=a.student_id and s.teacher_id=a.teacher_id and not s.archived
 where a.id=p_assignment_id and a.student_id=p_student_id and a.unassigned_at is null
 and a.status in ('assigned','in_progress','returned')
 for update of a;
 if not found then raise exception 'Homework unavailable or already submitted'; end if;
 if p_answers is not null then
   result:=public.save_public_student_homework(p_student_id,p_assignment_id,p_answers,p_submit);
 elsif p_submit then
   raise exception 'Submission requires answers';
 end if;
 if h.active_ms is null then return coalesce(result,'{}'::jsonb); end if;

 earliest:=floor(extract(epoch from h.assigned_at)*1000);
 latest:=floor(extract(epoch from clock_timestamp())*1000);
 if jsonb_typeof(p_active_ranges) is distinct from 'array' or jsonb_array_length(p_active_ranges)>128 then
   raise exception 'Invalid activity batch';
 end if;
 -- Invalid or out-of-window samples must not invalidate an otherwise valid save.
 with bounds as (
   select case when (v->>0) ~ '^[0-9]{1,14}$' then (v->>0)::bigint end as lo,
          case when (v->>1) ~ '^[0-9]{1,14}$' then (v->>1)::bigint end as hi
   from jsonb_array_elements(p_active_ranges) v
 )
 select range_agg(int8range(greatest(earliest,lo),least(latest,hi),'[)')) into incoming
 from bounds where hi>lo and lo<latest and hi>earliest;
 if incoming is not null then
   insert into homework_private.activity as a values (h.id,incoming)
   on conflict(assignment_id) do update set spans=a.spans+excluded.spans
   returning spans into merged;
   update public.homework_assignments set active_ms=(
     select sum(upper(r)-lower(r)) from unnest(merged) r
   ) where id=h.id;
 end if;
 return coalesce(result,'{}'::jsonb);
end;
$$;

create function public.save_secure_student_homework(
 p_access_token uuid,p_assignment_id uuid,p_answers jsonb,p_submit boolean,p_active_ranges jsonb
) returns jsonb language sql security definer set search_path='' as $$
 select public.save_public_student_homework(public.resolve_student_portal_token(p_access_token),
   p_assignment_id,p_answers,p_submit,p_active_ranges);
$$;
revoke all on function public.save_public_student_homework(uuid,uuid,jsonb,boolean,jsonb) from public,anon,authenticated;
revoke all on function public.save_secure_student_homework(uuid,uuid,jsonb,boolean,jsonb) from public,anon,authenticated;
-- Never enable a route for a role that cannot already save through it.
do $$
declare fn text; recipient text;
begin
 foreach fn in array array['save_secure_student_homework','save_public_student_homework'] loop
  foreach recipient in array array['anon','authenticated'] loop
   if has_function_privilege(recipient,'public.'||fn||'(uuid,uuid,jsonb,boolean)','EXECUTE') then
    execute format('grant execute on function public.%I(uuid,uuid,jsonb,boolean,jsonb) to %I',fn,recipient);
   end if;
  end loop;
 end loop;
end;
$$;
notify pgrst,'reload schema';
commit;
