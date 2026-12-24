-- NULL expected = preview. Apply requires the exact preview and the same owner.
create or replace function public.calendar_student_following(
  p_lesson_id bigint, p_student_id uuid, p_expected jsonb default null
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  student_name text;
  unique_name boolean;
  snapshot jsonb;
  affected integer;
begin
  select s.name into student_name from public.students s
    where s.teacher_id=owner_id and s.id=p_student_id for share;
  if not found then raise exception 'calendar_student_missing'; end if;
  select btrim(student_name)<>'' and not exists (
    select 1 from public.students s where s.teacher_id=owner_id
      and s.name=student_name and s.id<>p_student_id
  ) into unique_name;

  -- Lock in a consistent order, including the anchor. Never trust a client date or ID list.
  with zones as materialized (select name from pg_catalog.pg_timezone_names),
  eligible as materialized (
    select l.id,l.date,l.time,l.timezone,l.student_id,
      case when l.time ~ '^([01][0-9]|2[0-3])[:.][0-5][0-9](:[0-5][0-9])?$'
        and exists (select from zones z
                    where z.name=coalesce(nullif(l.timezone,''),'Europe/Minsk'))
      then (l.date+replace(l.time,'.',':')::time) at time zone coalesce(nullif(l.timezone,''),'Europe/Minsk')
      end as starts
    from public.lessons l
    where l.teacher_id=owner_id and l.status='pending' and l.group_id is null
      and coalesce(l.type,'individual')='individual'
      and (l.student_id=p_student_id or (l.student_id is null and unique_name and l.student=student_name))
      and not exists (select from public.lesson_members m where m.lesson_id=l.id)
      and not exists (select from public.live_sessions s where s.calendar_lesson_id=l.id)
      and not exists (select from public.calendar_live_notes n where n.lesson_id=l.id)
      and not exists (select from public.lesson_feedback f where f.lesson_id=l.id)
    order by l.id for update of l
  )
  select jsonb_build_object('name',student_name,'student',p_student_id,'anchor',p_lesson_id::text,
    'rows',jsonb_agg(jsonb_build_object('id',e.id::text,'date',e.date,'time',e.time,
      'timezone',e.timezone,'student_id',e.student_id) order by e.starts,e.id))
  into snapshot from eligible e join eligible a on a.id=p_lesson_id
  where a.starts>clock_timestamp() and (e.id=a.id or e.starts>a.starts);
  if snapshot->'rows' = 'null'::jsonb or snapshot->'rows'->0->>'id' is distinct from p_lesson_id::text
    then raise exception 'calendar_anchor_unavailable'; end if;
  if p_expected is null then return snapshot; end if;
  if snapshot<>p_expected then raise exception 'calendar_schedule_changed'; end if;

  delete from public.lessons l using jsonb_array_elements(snapshot->'rows') r
    where l.teacher_id=owner_id and l.id=(r->>'id')::bigint
      and l.status='pending' and l.group_id is null
      and (l.student_id=p_student_id or (l.student_id is null and l.student=student_name
        and not exists (select from public.students s where s.teacher_id=owner_id
                        and s.name=student_name and s.id<>p_student_id)))
      and not exists (select from public.live_sessions s where s.calendar_lesson_id=l.id)
      and not exists (select from public.lesson_members m where m.lesson_id=l.id)
      and case when l.time ~ '^([01][0-9]|2[0-3])[:.][0-5][0-9](:[0-5][0-9])?$'
        then (l.date+replace(l.time,'.',':')::time) at time zone coalesce(nullif(l.timezone,''),'Europe/Minsk') > clock_timestamp() end;
  get diagnostics affected = row_count;
  if affected<>jsonb_array_length(snapshot->'rows') then raise exception 'calendar_schedule_changed'; end if;
  return snapshot;
end $$;
revoke all on function public.calendar_student_following(bigint,uuid,jsonb) from public,anon;
grant execute on function public.calendar_student_following(bigint,uuid,jsonb) to authenticated;
notify pgrst, 'reload schema';
