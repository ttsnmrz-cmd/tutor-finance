-- DRAFT ONLY. Do not apply to production until the current function definition,
-- live-session status constraints and notes table write grants/policies are verified.
-- Preserve the material-title behavior from migration 040.
-- Serialize note writes with finish_calendar_live_session's FOR UPDATE lock.
BEGIN;
CREATE OR REPLACE FUNCTION public.save_calendar_session_notes(p_session_id uuid,p_plain text,p_html text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE;
BEGIN
 SELECT * INTO s FROM public.live_sessions
 WHERE id=p_session_id AND teacher_id=auth.uid() AND calendar_lesson_id IS NOT NULL AND status='active'
 FOR UPDATE;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'Session unavailable' USING ERRCODE='42501';
 END IF;
 INSERT INTO public.calendar_live_notes(teacher_id,lesson_id,title,plain,html,updated_at)
 VALUES(s.teacher_id,s.calendar_lesson_id,
  coalesce(
   (SELECT v.body->>'title' FROM public.teaching_lesson_versions v WHERE v.id=s.material_version_id AND v.teacher_id=s.teacher_id),
   (SELECT p.body->>'title' FROM public.teaching_lesson_plans p WHERE p.id=s.material_plan_id AND p.teacher_id=s.teacher_id),
   'Live Notes'),p_plain,p_html,now())
 ON CONFLICT(teacher_id,lesson_id) DO UPDATE SET title=excluded.title,plain=excluded.plain,html=excluded.html,updated_at=excluded.updated_at;
END;
$$;
REVOKE ALL ON FUNCTION public.save_calendar_session_notes(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_calendar_session_notes(uuid,text,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
