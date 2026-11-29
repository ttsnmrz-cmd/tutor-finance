-- Apply only after independent snapshot foundation and coordinated frontend rollout.
BEGIN;
CREATE OR REPLACE FUNCTION public.start_calendar_live_session(p_session_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE;
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND status IN ('ready','active') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Session not found, unauthorized, or completed'; END IF;
 IF s.material_snapshot_id IS NULL AND s.material_plan_id IS NOT NULL THEN
 PERFORM public.capture_live_material_snapshot(s.id,s.material_plan_id);
 END IF;
 UPDATE public.live_sessions SET status='active',started_at=coalesce(started_at,now()),updated_at=now() WHERE id=s.id;
END;
$$;
CREATE OR REPLACE FUNCTION public.change_calendar_live_material(p_session_id uuid,p_material_plan_id uuid,p_material_version_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE;
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND status IN ('ready','active') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Session not found or closed'; END IF;
 IF p_material_plan_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.teaching_lesson_plans WHERE id=p_material_plan_id AND teacher_id=auth.uid()) THEN RAISE EXCEPTION 'Material not found'; END IF;
 IF p_material_version_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.teaching_lesson_versions WHERE id=p_material_version_id AND plan_id=p_material_plan_id AND teacher_id=auth.uid()) THEN RAISE EXCEPTION 'Version not found'; END IF;
 IF p_material_plan_id IS NOT NULL THEN
 PERFORM public.capture_live_material_snapshot(s.id,p_material_plan_id);
 ELSE
 UPDATE public.live_sessions SET material_snapshot_id=NULL WHERE id=s.id;
 END IF;
 UPDATE public.live_sessions SET material_plan_id=p_material_plan_id,material_version_id=p_material_version_id,updated_at=now() WHERE id=s.id;
END;
$$;
CREATE OR REPLACE FUNCTION public.get_public_student_lesson_material(p_student_id uuid,p_calendar_lesson_id bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('session_id',s.id,'status',s.status,'snapshot_id',m.id,
 'title',src.body->>'title',
 'plan',jsonb_set(src.body-'teacherNote'-'privateNotes','{blocks}',coalesce((
 SELECT jsonb_agg((b-'teacherNote'-'privateNotes') || jsonb_build_object('items',coalesce((
 SELECT jsonb_agg(i-'privateNotes') FROM jsonb_array_elements(coalesce(b->'items','[]'::jsonb)) i
 ),'[]'::jsonb)))
 FROM jsonb_array_elements(coalesce(src.body->'blocks','[]'::jsonb)) b
 WHERE coalesce((b->>'hiddenFromStudent')::boolean,false)=false
 ),'[]'::jsonb)))
 FROM public.live_sessions s
 JOIN public.lessons l ON l.id=s.calendar_lesson_id AND l.teacher_id=s.teacher_id
 JOIN public.live_session_participants lp ON lp.session_id=s.id
 JOIN public.students st ON st.id=lp.student_id AND st.teacher_id=s.teacher_id
 LEFT JOIN public.live_material_snapshots m ON m.id=s.material_snapshot_id AND m.session_id=s.id AND m.teacher_id=s.teacher_id
 LEFT JOIN public.teaching_lesson_plans p ON p.id=s.material_plan_id AND p.teacher_id=s.teacher_id
 LEFT JOIN public.teaching_lesson_versions v ON v.id=s.material_version_id AND v.plan_id=p.id AND v.teacher_id=s.teacher_id
 CROSS JOIN LATERAL (SELECT CASE WHEN s.material_snapshot_id IS NOT NULL THEN m.body ELSE coalesce(v.body,p.body) END AS body) src
 WHERE st.id=p_student_id AND NOT st.archived AND l.id=p_calendar_lesson_id AND s.status='active' AND src.body IS NOT NULL
 AND (l.student_id=st.id OR EXISTS(SELECT 1 FROM public.lesson_members lm WHERE lm.lesson_id=l.id AND lm.student_id=st.id AND lm.teacher_id=s.teacher_id));
$$;
REVOKE ALL ON FUNCTION public.start_calendar_live_session(uuid),public.change_calendar_live_material(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.start_calendar_live_session(uuid),public.change_calendar_live_material(uuid,uuid,uuid) TO authenticated;
-- Existing student reader grants deliberately unchanged during legacy link transition.
COMMIT;
-- Draft limitations: snapshots capture current draft rather than selected published version.
-- Do not apply until frontend reads snapshots and existing session behavior is tested.
-- Existing active sessions without snapshots are not historically reconstructible.
-- Asset retention and snapshot-scoped progress are separate prerequisites.
