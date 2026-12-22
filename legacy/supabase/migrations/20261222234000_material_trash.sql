begin;
create schema material_private;
revoke all on schema material_private from public, anon, authenticated;

-- The composite key remains the conflict target for older Fillers clients.
alter table public.filler_question_banks add column id uuid not null default gen_random_uuid() unique;

do $$
declare rel regclass;
begin
 foreach rel in array array['public.teaching_lesson_plans'::regclass,
   'public.vocabulary_sets'::regclass,'public.filler_question_banks'::regclass,
   'diagnostic_private.materials'::regclass]
 loop
  execute format('alter table %s add column deleted_at timestamptz, add column purged_at timestamptz,
    add check (purged_at is null or deleted_at is not null)',rel);
  execute format('create index on %s (deleted_at,id) where deleted_at is not null and purged_at is null',rel);
  execute format('revoke delete, truncate on %s from public, anon, authenticated',rel);
  execute format('create policy material_active on %s as restrictive for all to authenticated, anon
    using (deleted_at is null) with check (deleted_at is null and purged_at is null)',rel);
 end loop;
end $$;

-- Existing published versions are immutable references for live sessions.
revoke delete, truncate, update on public.teaching_lesson_versions from public, anon, authenticated;

-- Serialize new uses against trash transitions, including SECURITY DEFINER
-- calendar/homework calls. Existing assignments can still progress.
create function material_private.require_active() returns trigger
language plpgsql security definer set search_path='' as $$
declare plan uuid; version uuid;
begin
 if tg_table_name='teaching_lesson_versions' then
  plan:=new.plan_id;
 elsif tg_table_name='live_sessions' then
  if tg_op='UPDATE' and (old.material_plan_id,old.material_version_id,old.teacher_id,old.calendar_lesson_id)
    is not distinct from (new.material_plan_id,new.material_version_id,new.teacher_id,new.calendar_lesson_id)
    then return new; end if;
  plan:=new.material_plan_id;
  version:=new.material_version_id;
  if version is not null then
   select v.plan_id into plan from public.teaching_lesson_versions v
     where v.id=version and v.teacher_id=new.teacher_id
       and (plan is null or v.plan_id=plan);
   if not found then raise exception 'Version unavailable' using errcode='42501'; end if;
  elsif plan is null then return new;
  end if;
 else
  if tg_op='UPDATE' and (old.material_plan_id,old.teacher_id,old.student_id)
    is not distinct from (new.material_plan_id,new.teacher_id,new.student_id)
    then return new; end if;
  plan:=new.material_plan_id;
 end if;
 perform 1 from public.teaching_lesson_plans p
  where p.id=plan and p.teacher_id=new.teacher_id and p.deleted_at is null for share;
 if not found then raise exception 'Material unavailable' using errcode='42501'; end if;
 return new;
end $$;
create trigger active_plan before insert on public.teaching_lesson_versions
 for each row execute function material_private.require_active();
create trigger active_plan before insert or update of material_plan_id, material_version_id, teacher_id, calendar_lesson_id
 on public.live_sessions for each row execute function material_private.require_active();
create trigger active_plan before insert or update of material_plan_id, teacher_id, student_id
 on public.homework_assignments for each row execute function material_private.require_active();

-- Amend exactly the four authoring reads. Preserve the deployed validation,
-- idempotent assignment retry, history, grading and student snapshot logic.
do $$
declare def text:=pg_get_functiondef('public.diagnostic_teacher(text,uuid,uuid,jsonb)'::regprocedure);
begin
 if regexp_count(def,'m[.]teacher_id=teacher')<>4 then
  raise exception 'Review changed diagnostic_teacher before applying trash';
 end if;
 execute replace(def,'m.teacher_id=teacher','m.teacher_id=teacher and m.deleted_at is null');
end $$;

-- These definer functions read the authoring source to append NEW exercises.
-- Leave all readers of the previously assigned snapshots unchanged.
do $$
declare fn regprocedure; def text; patched text;
begin
 foreach fn in array array[
  'public.apply_live_added_exercises(uuid,uuid,integer,integer)'::regprocedure,
  'public.edit_homework_exercises(uuid,text[],text[])'::regprocedure
 ] loop
  def:=pg_get_functiondef(fn);
  if fn='public.apply_live_added_exercises(uuid,uuid,integer,integer)'::regprocedure then
   patched:=replace(def,'p.id=m.source_plan_id','p.id=m.source_plan_id and p.deleted_at is null');
  else
   patched:=replace(def,'WHERE id = v_assignment.material_plan_id',
     'WHERE deleted_at is null AND id = v_assignment.material_plan_id');
  end if;
  if def=patched then raise exception 'Review changed %',fn; end if;
  execute patched;
 end loop;
end $$;

-- Reserve quota while a restore is possible. Permanent retention solely
-- for history must not consume the teacher's material allowance.
do $$
declare def text:=pg_get_functiondef('public.enforce_platform_material_limit()'::regprocedure);
begin
 if position('FROM public.teaching_lesson_plans WHERE teacher_id=new.teacher_id;' in def)=0 then
  raise exception 'Review changed material quota';
 end if;
 execute replace(def,'FROM public.teaching_lesson_plans WHERE teacher_id=new.teacher_id;',
  'FROM public.teaching_lesson_plans WHERE teacher_id=new.teacher_id AND purged_at IS NULL;');
end $$;

create view material_private.items as
 select 'lesson'::text kind,id,teacher_id,body->>'title' title,deleted_at
 from public.teaching_lesson_plans where deleted_at is not null and purged_at is null
 union all select 'vocabulary',id,teacher_id,name,deleted_at
 from public.vocabulary_sets where deleted_at is not null and purged_at is null
 union all select 'filler',id,teacher_id,game||' · '||category||' · '||level,deleted_at
 from public.filler_question_banks where deleted_at is not null and purged_at is null
 union all select 'diagnostic',id,teacher_id,package#>>'{test,title}',deleted_at
 from diagnostic_private.materials where deleted_at is not null and purged_at is null;

create function material_private.source(kind text) returns regclass
language sql stable set search_path='' as $$
 select case kind when 'lesson' then 'public.teaching_lesson_plans'::regclass
 when 'vocabulary' then 'public.vocabulary_sets'::regclass
 when 'filler' then 'public.filler_question_banks'::regclass
 when 'diagnostic' then 'diagnostic_private.materials'::regclass end
$$;

-- Caller holds the row FOR UPDATE. Never touch storage, attempts, snapshots
-- or shared media. Retain the source whenever a historical reference exists.
create function material_private.finish(kind text, target uuid) returns void
language plpgsql set search_path='' as $$
begin
 if kind='lesson' and (
   exists(select from public.teaching_lesson_versions where plan_id=target)
   or exists(select from public.live_sessions where material_plan_id=target)
   or exists(select from public.live_material_snapshots where source_plan_id=target)
   or exists(select from public.homework_assignments where material_plan_id=target))
 or kind='diagnostic' and exists(select from diagnostic_private.assignments where material_id=target)
 then
  execute format('update %s set purged_at=clock_timestamp() where id=$1',material_private.source(kind)) using target;
 else
  execute format('delete from %s where id=$1',material_private.source(kind)) using target;
 end if;
end $$;

create function public.material_trash(p_action text,p_kind text default null,
 p_id uuid default null,p_deleted_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 owner_id uuid:=auth.uid();
 rel regclass:=material_private.source(p_kind);
 stamp timestamptz;
 affected integer;
 result jsonb;
begin
 if owner_id is null or public.platform_teacher_access_mode() is distinct from 'active' then
  raise exception 'Teacher unavailable' using errcode='42501';
 end if;
 if p_action='list' then
  select coalesce(jsonb_agg(to_jsonb(i)-'teacher_id'||jsonb_build_object('expires_at',i.deleted_at+interval '168 hours')
     order by i.deleted_at desc,i.id),'[]') into result
  from material_private.items i where teacher_id=owner_id and deleted_at>statement_timestamp()-interval '168 hours';
  return result;
 end if;
 if rel is null or p_action is null or p_action not in ('move','restore','purge') then
  raise exception 'Invalid trash request' using errcode='22023';
 end if;
 execute format('select deleted_at from %s where id=$1 and teacher_id=$2 and purged_at is null for update',rel)
  into stamp using p_id,owner_id;
 get diagnostics affected = row_count;
 if affected=0 then raise exception 'Material unavailable' using errcode='PT409'; end if;
 if stamp is null and p_action='move' then
  execute format('update %s set deleted_at=clock_timestamp() where id=$1 and teacher_id=$2 and deleted_at is null',rel)
    using p_id,owner_id;
  select to_jsonb(i)-'teacher_id'||jsonb_build_object('expires_at',i.deleted_at+interval '168 hours')
   into result from material_private.items i where teacher_id=owner_id and kind=p_kind and id=p_id;
  if result is not null then return result; end if;
 elsif p_action in ('restore','purge') and stamp=p_deleted_at and stamp>clock_timestamp()-interval '168 hours' then
  if p_action='purge' then
   perform material_private.finish(p_kind,p_id);
  elsif p_kind='lesson' then
   update public.teaching_lesson_plans p set deleted_at=null,
    section_id=(select s.id from public.material_sections s where s.id=p.section_id and s.teacher_id=owner_id)
    where p.id=p_id;
  else
   execute format('update %s set deleted_at=null where id=$1',rel) using p_id;
  end if;
  return 'true'::jsonb;
 end if;
 raise exception 'Trash item changed or expired' using errcode='PT409';
end $$;
revoke all on function public.material_trash(text,text,uuid,timestamptz) from public, anon, authenticated;
grant execute on function public.material_trash(text,text,uuid,timestamptz) to authenticated;

create function material_private.cleanup() returns integer
language plpgsql set search_path='' as $$
declare kind text; target uuid; done integer:=0;
begin
 foreach kind in array array['lesson','vocabulary','filler','diagnostic'] loop
  for target in execute format('select id from %s where purged_at is null
    and deleted_at<=statement_timestamp()-interval ''168 hours''
    order by deleted_at,id limit 100 for update skip locked',material_private.source(kind))
  loop
   perform material_private.finish(kind,target);
   done:=done+1;
  end loop;
 end loop;
 return done;
end $$;
revoke all on all functions in schema material_private from public, anon, authenticated;
select cron.schedule('materials-trash-daily','17 3 * * *','select material_private.cleanup()');
notify pgrst,'reload schema';
commit;
