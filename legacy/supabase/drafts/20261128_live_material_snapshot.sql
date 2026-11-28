-- Draft migration: apply only after teacher and student snapshot loading is aligned.
-- Existing sessions are not backfilled: their historical material is unknown.
BEGIN;
CREATE OR REPLACE FUNCTION public.start_calendar_live_session(p_session_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
 s public.live_sessions%ROWTYPE;
 v_id uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 SELECT * INTO s FROM public.live_sessions
 WHERE id=p_session_id AND teacher_id=auth.uid() AND status IN ('ready','active')
 FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Session not found, unauthorized, or completed'; END IF;
 IF s.material_plan_id IS NOT NULL AND s.material_version_id IS NULL THEN
   INSERT INTO public.teaching_lesson_versions(plan_id,teacher_id,title,body)
   SELECT p.id,p.teacher_id,coalesce(nullif(p.body->>'title',''),'Lesson'),p.body
   FROM public.teaching_lesson_plans p
   WHERE p.id=s.material_plan_id AND p.teacher_id=auth.uid()
   RETURNING id INTO v_id;
   IF v_id IS NULL THEN RAISE EXCEPTION 'Material not found'; END IF;
 ELSE
   v_id:=s.material_version_id;
 END IF;
 UPDATE public.live_sessions SET status='active',material_version_id=v_id,
 started_at=coalesce(started_at,now()),updated_at=now() WHERE id=s.id;
END;
$$;
REVOKE ALL ON FUNCTION public.start_calendar_live_session(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.start_calendar_live_session(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
