-- Staging draft: private lease and health bookkeeping. No cron, no lesson writes.
BEGIN;
CREATE TABLE google_calendar_private.worker_state (
 teacher_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 connection_id uuid NOT NULL REFERENCES google_calendar_private.connections(id) ON DELETE CASCADE,
 lease_id uuid,
 lease_until timestamptz,
 next_run_at timestamptz NOT NULL DEFAULT now(),
 failures integer NOT NULL DEFAULT 0 CHECK(failures BETWEEN 0 AND 12),
 last_attempt_at timestamptz,
 last_result text CHECK(last_result IN ('idle','applied','stale','unavailable','reconnect_required')),
 last_review_count integer NOT NULL DEFAULT 0 CHECK(last_review_count>=0),
 CHECK((lease_id IS NULL)=(lease_until IS NULL))
);
ALTER TABLE google_calendar_private.worker_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON google_calendar_private.worker_state FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.pp_google_calendar_worker_claim(p_teacher uuid DEFAULT NULL,p_force boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE m google_calendar_private.teacher_calendar_mode; token uuid:=gen_random_uuid(); ts timestamptz:=clock_timestamp();
BEGIN
 -- Mode lock serializes claims; lease persists across external network I/O.
 SELECT t.* INTO m FROM google_calendar_private.teacher_calendar_mode t
 LEFT JOIN google_calendar_private.worker_state w ON w.teacher_id=t.teacher_id
 WHERE (p_teacher IS NULL OR t.teacher_id=p_teacher) AND t.mode='google' AND t.setup='active' AND t.health IN ('ready','unavailable')
 AND EXISTS(SELECT 1 FROM google_calendar_private.oauth_grants g JOIN google_calendar_private.connections c ON c.teacher_id=g.teacher_id AND c.google_subject=g.google_subject WHERE g.teacher_id=t.teacher_id AND c.id=t.connection_id)
 AND NOT EXISTS(SELECT 1 FROM public.platform_teacher_controls c WHERE c.teacher_id=t.teacher_id AND (c.access_status='blocked' OR (c.access_status='paused' AND (c.pause_until IS NULL OR c.pause_until>ts))))
 AND (w.teacher_id IS NULL OR (w.lease_until IS NULL OR w.lease_until<=ts) AND (w.connection_id<>t.connection_id OR w.next_run_at<=ts OR (p_teacher IS NOT NULL AND t.health='ready' AND (w.last_attempt_at IS NULL OR w.last_attempt_at<=ts-make_interval(secs=>CASE WHEN p_force THEN 15 ELSE 60 END)))))
 ORDER BY COALESCE(w.next_run_at,'-infinity'::timestamptz),t.teacher_id
 LIMIT 1 FOR UPDATE OF t SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL; END IF;
 INSERT INTO google_calendar_private.worker_state(teacher_id,connection_id,lease_id,lease_until,next_run_at,last_attempt_at)
 VALUES(m.teacher_id,m.connection_id,token,ts+interval '3 minutes',ts+interval '5 minutes',ts)
 ON CONFLICT(teacher_id) DO UPDATE SET connection_id=EXCLUDED.connection_id,lease_id=EXCLUDED.lease_id,lease_until=EXCLUDED.lease_until,next_run_at=EXCLUDED.next_run_at,last_attempt_at=EXCLUDED.last_attempt_at,
 failures=CASE WHEN worker_state.connection_id=EXCLUDED.connection_id THEN worker_state.failures ELSE 0 END;
 RETURN jsonb_build_object('teacherId',m.teacher_id,'connectionId',m.connection_id,'calendarId',m.calendar_id,'generation',m.generation,'mode',m.mode,'setup',m.setup,'health',m.health,'leaseId',token);
END $$;
CREATE FUNCTION public.pp_google_calendar_worker_finish(p_teacher uuid,p_connection uuid,p_lease uuid,p_generation bigint,p_result text,p_reviews integer DEFAULT 0)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE m google_calendar_private.teacher_calendar_mode; w google_calendar_private.worker_state; ts timestamptz:=clock_timestamp(); n integer;
BEGIN
 IF p_result IS NULL OR p_result NOT IN ('idle','applied','stale','unavailable','reconnect_required') OR p_reviews IS NULL OR p_reviews<0 THEN RAISE EXCEPTION 'Invalid worker result'; END IF;
 SELECT * INTO m FROM google_calendar_private.teacher_calendar_mode WHERE teacher_id=p_teacher FOR UPDATE;
 SELECT * INTO w FROM google_calendar_private.worker_state WHERE teacher_id=p_teacher AND connection_id=p_connection AND lease_id=p_lease AND lease_until>ts FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF m.mode IS DISTINCT FROM 'google' OR m.setup IS DISTINCT FROM 'active' OR m.connection_id IS DISTINCT FROM p_connection OR m.generation IS DISTINCT FROM p_generation THEN
  UPDATE google_calendar_private.worker_state SET lease_id=NULL,lease_until=NULL,last_result='stale' WHERE teacher_id=p_teacher;
  RETURN false;
 END IF;
 n:=CASE WHEN p_result='unavailable' THEN least(w.failures+1,12) WHEN p_result IN ('idle','applied') THEN 0 ELSE w.failures END;
 UPDATE google_calendar_private.worker_state SET lease_id=NULL,lease_until=NULL,failures=n,last_result=p_result,last_review_count=p_reviews,
 next_run_at=ts+make_interval(mins=>CASE WHEN p_result='unavailable' THEN least(60,5*(2^least(n,4))::integer) ELSE 5 END)
 WHERE teacher_id=p_teacher;
 IF p_result IN ('idle','applied') THEN
  UPDATE google_calendar_private.teacher_calendar_mode SET health='ready',last_sync_at=ts WHERE teacher_id=p_teacher;
 ELSIF p_result='reconnect_required' THEN
  UPDATE google_calendar_private.teacher_calendar_mode SET health='reconnect_required',generation=generation+1 WHERE teacher_id=p_teacher;
 ELSIF p_result='unavailable' THEN
  UPDATE google_calendar_private.teacher_calendar_mode SET health='unavailable' WHERE teacher_id=p_teacher;
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.pp_google_calendar_worker_claim(uuid,boolean) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.pp_google_calendar_worker_finish(uuid,uuid,uuid,bigint,text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pp_google_calendar_worker_claim(uuid,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.pp_google_calendar_worker_finish(uuid,uuid,uuid,bigint,text,integer) TO service_role;
-- Add metadata to the existing access response, without another client request.
CREATE OR REPLACE FUNCTION public.get_platform_access_state()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE m google_calendar_private.teacher_calendar_mode; access_mode text;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 access_mode:=public.platform_teacher_access_mode();
 SELECT * INTO m FROM google_calendar_private.teacher_calendar_mode WHERE teacher_id=auth.uid();
 RETURN jsonb_build_object('access_status',access_mode,'is_admin',public.platform_admin_is_admin(),
 'calendarSync',CASE WHEN access_mode='active' AND m.mode='google' AND m.setup='active' THEN jsonb_build_object('mode','google','health',m.health,'lastSyncAt',m.last_sync_at,'generation',m.generation) ELSE jsonb_build_object('mode','native') END);
END $$;
REVOKE ALL ON FUNCTION public.get_platform_access_state() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_platform_access_state() TO authenticated;
COMMIT;
