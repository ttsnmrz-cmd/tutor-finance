-- Read-only projection. Only the authenticated wrapper may call it.
create or replace function public.feedback_context_fields(plan jsonb, answers jsonb)
returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object(
   'title',plan->>'title','level',plan->>'cefr',
   'goal',coalesce((select string_agg(nullif(trim(o->>'text'),''), ' · ' order by n)
     from jsonb_array_elements(plan->'objectives') with ordinality obj(o,n)),plan->>'outcomes'),
   'completed',coalesce((select jsonb_agg(b->>'title' order by n)
     from jsonb_array_elements(plan->'blocks') with ordinality blocks(b,n)
     where b->>'scope'='lesson' and nullif(trim(b->>'title'),'') is not null
       and b->>'hiddenFromStudent' is distinct from 'true'
       and (b->>'reserveForLesson' is distinct from 'true' or b->>'reserveRevealedForLesson'='true')
       -- Position and passed are navigation. Require a saved check and response.
       and (answers->((b->>'id')||':checked')='true'::jsonb
         or answers->((b->>'id')||':imageGapChecked')='true'::jsonb)
       and exists (select 1 from unnest(array['answers','placements','order','imageGapAnswers','imageGapPlaced']) field
         where jsonb_path_exists(answers->((b->>'id')||':'||field),
           '$.** ? (@.type() == "number" || @.type() == "boolean" || (@.type() == "string" && @ != ""))'))
   ),'[]'::jsonb)
 );
$$;
revoke all on function public.feedback_context_fields(jsonb,jsonb) from public,anon,authenticated;

create or replace function public.get_lesson_feedback_context(p_lesson_id bigint)
returns jsonb language sql stable security definer set search_path='' as $$
 select public.feedback_context_fields(coalesce(m.body,v.body),p.state->'answers')
 from public.lessons l
 join public.live_sessions s on s.calendar_lesson_id=l.id and s.teacher_id=l.teacher_id
 left join public.live_material_snapshots m on m.session_id=s.id and m.id=s.material_snapshot_id and m.teacher_id=s.teacher_id
 left join public.teaching_lesson_versions v on v.id=s.material_version_id and v.teacher_id=s.teacher_id
 left join public.live_snapshot_progress p on p.session_id=s.id and p.snapshot_id=m.id
   and p.student_id=l.student_id and l.group_id is null
 where l.id=p_lesson_id and l.teacher_id=auth.uid()
   and l.id=any(public.get_lesson_feedback_eligible_ids(array[p_lesson_id]))
   and s.status='completed' and s.ended_at is not null
 order by s.updated_at desc nulls last,s.id limit 1;
$$;
revoke all on function public.get_lesson_feedback_context(bigint) from public,anon,authenticated;
grant execute on function public.get_lesson_feedback_context(bigint) to authenticated;
