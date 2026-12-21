-- Historical material only. No draft, progress or student profile joins.
create or replace function public.get_lesson_feedback_context(p_lesson_id bigint)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(m.body,v.body)
 from public.lessons l
 join public.live_sessions s on s.calendar_lesson_id=l.id and s.teacher_id=l.teacher_id
 left join public.live_material_snapshots m on m.session_id=s.id and m.id=s.material_snapshot_id and m.teacher_id=s.teacher_id
 left join public.teaching_lesson_versions v on v.id=s.material_version_id and v.teacher_id=s.teacher_id
 where l.id=p_lesson_id and l.teacher_id=auth.uid()
   and l.id=any(public.get_lesson_feedback_eligible_ids(array[p_lesson_id]))
   and s.status='completed' and s.ended_at is not null
 order by s.updated_at desc nulls last,s.id limit 1;
$$;
revoke all on function public.get_lesson_feedback_context(bigint) from public,anon,authenticated;
grant execute on function public.get_lesson_feedback_context(bigint) to authenticated;
