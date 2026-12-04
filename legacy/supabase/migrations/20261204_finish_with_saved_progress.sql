-- Apply before deploying the client. The existing strict finish RPC remains available.
BEGIN;
CREATE OR REPLACE FUNCTION public.finish_calendar_live_session_with_saved_progress(p_session_id uuid,p_snapshot_id uuid,p_revisions jsonb,p_unconfirmed_students uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; v_revisions jsonb;
BEGIN
 -- #203 also supports deployments without a PostgREST pre-request hook.
 IF to_regprocedure('public.platform_teacher_access_mode()') IS NOT NULL THEN
  IF public.platform_teacher_access_mode() IS DISTINCT FROM 'active' THEN
   RAISE EXCEPTION 'Teacher account unavailable' USING ERRCODE='42501';
  END IF;
 END IF;
 -- save_snapshot_progress acquires a SHARE lock on this same row.
 -- Once locked, no further save can pass the active-session check.
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND material_snapshot_id IS NOT NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Session unavailable' USING ERRCODE='42501'; END IF;
 IF s.material_snapshot_id IS DISTINCT FROM p_snapshot_id THEN RAISE EXCEPTION 'Material changed; review before finishing' USING ERRCODE='PT409'; END IF;
 IF s.status='completed' THEN RETURN; END IF;
 IF s.status<>'active' THEN RAISE EXCEPTION 'Session not active' USING ERRCODE='42501'; END IF;
 IF p_revisions IS NULL OR jsonb_typeof(p_revisions)<>'object' THEN RAISE EXCEPTION 'Invalid finish revisions' USING ERRCODE='22023'; END IF;
 SELECT coalesce(jsonb_object_agg(lp.student_id::text,coalesce(p.revision,0)),'{}'::jsonb) INTO v_revisions
 FROM public.live_session_participants lp
 JOIN public.students st ON st.id=lp.student_id AND st.teacher_id=s.teacher_id AND NOT st.archived
 LEFT JOIN public.live_snapshot_progress p ON p.session_id=s.id AND p.snapshot_id=s.material_snapshot_id AND p.student_id=lp.student_id
 WHERE lp.session_id=s.id;
 IF v_revisions IS DISTINCT FROM p_revisions THEN RAISE EXCEPTION 'Progress changed; review before finishing' USING ERRCODE='PT409'; END IF;
 IF p_unconfirmed_students IS NULL OR cardinality(p_unconfirmed_students)=0 OR EXISTS (
  SELECT 1 FROM unnest(p_unconfirmed_students) AS u(student_id)
  WHERE u.student_id IS NULL OR NOT (v_revisions ? u.student_id::text)
 ) THEN RAISE EXCEPTION 'Invalid unconfirmed students' USING ERRCODE='22023'; END IF;
 IF v_revisions='{}'::jsonb OR EXISTS (
  SELECT 1 FROM jsonb_each_text(v_revisions) r
  WHERE NOT (r.key::uuid=ANY(p_unconfirmed_students))
    AND NOT EXISTS (SELECT 1 FROM public.live_snapshot_finish_ack a
   WHERE a.session_id=s.id AND a.snapshot_id=s.material_snapshot_id AND a.student_id=r.key::uuid AND a.revision=r.value::bigint)
 ) THEN RAISE EXCEPTION 'Student confirmation required' USING ERRCODE='PT412'; END IF;
 UPDATE public.live_sessions SET status='completed',ended_at=coalesce(ended_at,now()),updated_at=now() WHERE id=s.id;
END;
$$;
REVOKE ALL ON FUNCTION public.finish_calendar_live_session_with_saved_progress(uuid,uuid,jsonb,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_calendar_live_session_with_saved_progress(uuid,uuid,jsonb,uuid[]) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
