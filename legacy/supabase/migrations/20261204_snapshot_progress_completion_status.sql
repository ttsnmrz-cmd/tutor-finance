BEGIN;
CREATE OR REPLACE FUNCTION public.get_snapshot_progress_with_status(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_access_token uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE progress jsonb;
BEGIN
 progress:=public.get_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token);
 IF EXISTS (SELECT 1 FROM public.live_sessions WHERE id=p_session_id AND status='completed') THEN
  RETURN progress||'{"status":"completed"}'::jsonb;
 END IF;
 RETURN progress;
END;
$$;
REVOKE ALL ON FUNCTION public.get_snapshot_progress_with_status(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_snapshot_progress_with_status(uuid,uuid,uuid,uuid) TO anon,authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
