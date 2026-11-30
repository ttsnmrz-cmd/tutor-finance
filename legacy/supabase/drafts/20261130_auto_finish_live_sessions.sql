-- Draft: apply after snapshot progress migration and staging review.
BEGIN;
CREATE FUNCTION public.finish_calendar_live_session_teacher(p_session_id uuid,p_snapshot_id uuid,p_revisions jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; v_revisions jsonb;
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND material_snapshot_id IS NOT NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Session unavailable' USING ERRCODE='42501'; END IF;
 IF s.material_snapshot_id IS DISTINCT FROM p_snapshot_id THEN RAISE EXCEPTION 'Material changed' USING ERRCODE='PT409'; END IF;
 IF s.status='completed' THEN RETURN; END IF;
 IF s.status<>'active' THEN RAISE EXCEPTION 'Session not active' USING ERRCODE='42501'; END IF;
 IF p_revisions IS NULL OR jsonb_typeof(p_revisions)<>'object' THEN RAISE EXCEPTION 'Invalid finish revisions' USING ERRCODE='22023'; END IF;
 SELECT coalesce(jsonb_object_agg(lp.student_id::text,coalesce(p.revision,0)),'{}'::jsonb) INTO v_revisions
 FROM public.live_session_participants lp
 JOIN public.students st ON st.id=lp.student_id AND st.teacher_id=s.teacher_id AND NOT st.archived
 LEFT JOIN public.live_snapshot_progress p ON p.session_id=s.id AND p.snapshot_id=s.material_snapshot_id AND p.student_id=lp.student_id
 WHERE lp.session_id=s.id;
 IF v_revisions IS DISTINCT FROM p_revisions THEN RAISE EXCEPTION 'Progress changed' USING ERRCODE='PT409'; END IF;
 UPDATE public.live_sessions SET status='completed',ended_at=coalesce(ended_at,now()),updated_at=now() WHERE id=s.id;
END;
$$;
REVOKE ALL ON FUNCTION public.finish_calendar_live_session_teacher(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_calendar_live_session_teacher(uuid,uuid,jsonb) TO authenticated;
CREATE FUNCTION public.get_snapshot_lifecycle(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_access_token uuid,p_touch boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_status text;
BEGIN
 IF p_touch THEN
  IF p_access_token IS NOT NULL OR auth.uid() IS NULL THEN RAISE EXCEPTION 'Teacher required' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 IF NOT public.access_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token,false) THEN RAISE EXCEPTION 'Progress unavailable' USING ERRCODE='42501'; END IF;
 SELECT status INTO v_status FROM public.live_sessions WHERE id=p_session_id;
 IF p_touch AND v_status='active' THEN UPDATE public.live_sessions SET updated_at=now() WHERE id=p_session_id AND material_snapshot_id=p_snapshot_id; END IF;
 RETURN v_status;
END;
$$;
REVOKE ALL ON FUNCTION public.get_snapshot_lifecycle(uuid,uuid,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_snapshot_lifecycle(uuid,uuid,uuid,uuid,boolean) TO anon,authenticated;
CREATE FUNCTION public.auto_finish_snapshot_sessions()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_id uuid; v_count integer:=0;
BEGIN
 FOR v_id IN SELECT s.id FROM public.live_sessions s JOIN public.lessons l ON l.id=s.calendar_lesson_id AND l.teacher_id=s.teacher_id
 WHERE s.status='active' AND s.material_snapshot_id IS NOT NULL AND s.started_at IS NOT NULL AND l.status='conducted'
 AND CASE WHEN l.time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND l.timezone IN (SELECT name FROM pg_catalog.pg_timezone_names)
 THEN ((l.date+l.time::time) AT TIME ZONE l.timezone)+make_interval(mins=>l.duration+15)<=now() ELSE false END
 AND greatest(s.started_at,coalesce(s.updated_at,s.started_at))<=now()-interval '10 minutes'
 FOR UPDATE OF s SKIP LOCKED
 LOOP
  IF NOT EXISTS(SELECT 1 FROM public.live_snapshot_progress p WHERE p.session_id=v_id AND p.updated_at>now()-interval '10 minutes') THEN
   UPDATE public.live_sessions SET status='completed',ended_at=coalesce(ended_at,now()),updated_at=now() WHERE id=v_id AND status='active';
   IF FOUND THEN v_count:=v_count+1; END IF;
  END IF;
 END LOOP;
 RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.auto_finish_snapshot_sessions() FROM PUBLIC,anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;