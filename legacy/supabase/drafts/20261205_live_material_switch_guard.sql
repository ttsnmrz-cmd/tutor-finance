-- #328: bounded, server-authoritative handoff for both active material operations.
-- Install before client rollout, with no active lessons. No Realtime dependency.
BEGIN;
CREATE TABLE public.live_material_switch_requests(
 session_id uuid PRIMARY KEY REFERENCES public.live_sessions(id) ON DELETE CASCADE,
 snapshot_id uuid NOT NULL,
 request_id uuid NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL
);
CREATE TABLE public.live_material_switch_clients(
 session_id uuid NOT NULL REFERENCES public.live_sessions(id) ON DELETE CASCADE,
 snapshot_id uuid NOT NULL,
 student_id uuid NOT NULL,
 client_id uuid NOT NULL,
 expires_at timestamptz NOT NULL,
 required_request uuid,
 acknowledged_revision bigint,
 PRIMARY KEY(session_id,client_id)
);
ALTER TABLE public.live_material_switch_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_material_switch_clients ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_material_switch_requests,public.live_material_switch_clients FROM PUBLIC,anon,authenticated;

-- Each mounted student tab registers before accepting input. A captured participant
-- remains required for this request even when its heartbeat stops.
CREATE FUNCTION public.live_material_switch_student(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_access_token uuid,p_client_id uuid,p_request_id uuid,p_revision bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; r public.live_material_switch_requests%ROWTYPE; actual bigint; lease_until timestamptz;
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id FOR UPDATE;
 IF NOT FOUND OR p_access_token IS NULL OR p_client_id IS NULL OR NOT public.access_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token,false) THEN
  RAISE EXCEPTION 'Progress unavailable' USING ERRCODE='42501';
 END IF;
 IF s.status<>'active' OR s.material_snapshot_id IS DISTINCT FROM p_snapshot_id THEN
  RETURN jsonb_build_object('current',false);
 END IF;
 SELECT * INTO r FROM public.live_material_switch_requests WHERE session_id=s.id AND snapshot_id=p_snapshot_id AND expires_at>clock_timestamp();
 -- Keep the number of registered tabs bounded without dropping a required tab.
 IF r.request_id IS NULL THEN
  DELETE FROM public.live_material_switch_clients WHERE session_id=s.id AND expires_at<=clock_timestamp();
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.live_material_switch_clients WHERE session_id=s.id AND client_id=p_client_id)
 AND (SELECT count(*) FROM public.live_material_switch_clients WHERE session_id=s.id AND student_id=p_student_id)>=8 THEN
  RAISE EXCEPTION 'Too many open lesson tabs' USING ERRCODE='PT429';
 END IF;
 lease_until:=clock_timestamp()+interval '20 seconds';
 INSERT INTO public.live_material_switch_clients AS c(session_id,snapshot_id,student_id,client_id,expires_at,required_request)
 VALUES(s.id,p_snapshot_id,p_student_id,p_client_id,lease_until,r.request_id)
 ON CONFLICT(session_id,client_id) DO UPDATE SET
 expires_at=excluded.expires_at,
 required_request=excluded.required_request,
 acknowledged_revision=CASE WHEN c.required_request IS NOT DISTINCT FROM excluded.required_request THEN c.acknowledged_revision ELSE NULL END
 WHERE c.snapshot_id=p_snapshot_id AND c.student_id=p_student_id
 AND (c.expires_at<=clock_timestamp()+interval '12 seconds' OR c.required_request IS DISTINCT FROM excluded.required_request);
 IF NOT FOUND AND NOT EXISTS(SELECT 1 FROM public.live_material_switch_clients WHERE session_id=s.id AND client_id=p_client_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id) THEN RAISE EXCEPTION 'Client scope changed' USING ERRCODE='42501'; END IF;
 IF r.request_id IS NOT NULL AND p_request_id=r.request_id AND p_revision IS NOT NULL THEN
  SELECT coalesce((SELECT revision FROM public.live_snapshot_progress WHERE session_id=s.id AND snapshot_id=p_snapshot_id AND student_id=p_student_id),0) INTO actual;
  IF actual IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'Progress changed' USING ERRCODE='PT409'; END IF;
  UPDATE public.live_material_switch_clients SET acknowledged_revision=p_revision WHERE session_id=s.id AND client_id=p_client_id AND acknowledged_revision IS DISTINCT FROM p_revision;
 END IF;
 RETURN jsonb_build_object('current',true,'request_id',r.request_id);
END;
$$;

CREATE FUNCTION public.begin_live_material_switch(p_session_id uuid,p_snapshot_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; request_key uuid:=gen_random_uuid();
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Session unavailable' USING ERRCODE='42501'; END IF;
 IF s.material_snapshot_id IS DISTINCT FROM p_snapshot_id OR p_snapshot_id IS NULL THEN RAISE EXCEPTION 'Material changed' USING ERRCODE='PT409'; END IF;
 IF EXISTS(SELECT 1 FROM public.live_material_switch_requests WHERE session_id=s.id AND expires_at>clock_timestamp()) THEN RAISE EXCEPTION 'Material switch already in progress' USING ERRCODE='PT409'; END IF;
 DELETE FROM public.live_material_switch_requests WHERE session_id=s.id;
 DELETE FROM public.live_material_switch_clients WHERE session_id=s.id AND (snapshot_id<>p_snapshot_id OR expires_at<=clock_timestamp());
 INSERT INTO public.live_material_switch_requests VALUES(s.id,p_snapshot_id,request_key,clock_timestamp()+interval '20 seconds');
 UPDATE public.live_material_switch_clients SET required_request=request_key,acknowledged_revision=NULL WHERE session_id=s.id AND snapshot_id=p_snapshot_id;
 RETURN request_key;
END;
$$;

CREATE FUNCTION public.live_material_switch_ready(p_session_id uuid,p_request_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; r public.live_material_switch_requests%ROWTYPE;
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Session unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM public.live_material_switch_requests WHERE session_id=s.id AND request_id=p_request_id AND snapshot_id=s.material_snapshot_id AND expires_at>clock_timestamp();
 IF NOT FOUND THEN RAISE EXCEPTION 'Material switch expired or changed' USING ERRCODE='PT409'; END IF;
 RETURN NOT EXISTS(
  SELECT 1 FROM public.live_material_switch_clients c
  LEFT JOIN public.live_snapshot_progress p ON p.session_id=c.session_id AND p.snapshot_id=c.snapshot_id AND p.student_id=c.student_id
  WHERE c.session_id=s.id AND c.required_request=r.request_id
  AND c.acknowledged_revision IS DISTINCT FROM coalesce(p.revision,0)
 );
END;
$$;

CREATE FUNCTION public.cancel_live_material_switch(p_session_id uuid,p_request_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Session unavailable' USING ERRCODE='42501'; END IF;
 DELETE FROM public.live_material_switch_requests WHERE session_id=p_session_id AND request_id=p_request_id;
END;
$$;

-- Existing RPCs cannot bypass the handoff for an active snapshot. Initial capture
-- (no previous snapshot) and historical/ready session paths remain unchanged.
CREATE FUNCTION public.guard_active_material_switch()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE request uuid;
BEGIN
 IF OLD.status='active' AND OLD.material_snapshot_id IS NOT NULL AND NEW.material_snapshot_id IS DISTINCT FROM OLD.material_snapshot_id THEN
  request:=nullif(current_setting('pp.material_switch_request',true),'')::uuid;
  IF request IS NULL OR NOT public.live_material_switch_ready(OLD.id,request) THEN
   RAISE EXCEPTION 'Student progress is not confirmed' USING ERRCODE='PT412';
  END IF;
  DELETE FROM public.live_material_switch_requests WHERE session_id=OLD.id AND request_id=request;
  DELETE FROM public.live_material_switch_clients WHERE session_id=OLD.id;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER pp_guard_active_material_switch BEFORE UPDATE OF material_snapshot_id ON public.live_sessions
 FOR EACH ROW EXECUTE FUNCTION public.guard_active_material_switch();

-- The wrapper ties the request to the exact teacher operation; the trigger checks
-- again atomically with the snapshot update. Any failure rolls the operation back.
CREATE FUNCTION public.commit_live_material_switch(p_session_id uuid,p_request_id uuid,p_kind text,p_revision integer,p_reset_exercise_ids text[],p_material_plan_id uuid,p_material_version_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; result uuid;
BEGIN
 IF NOT public.live_material_switch_ready(p_session_id,p_request_id) THEN RAISE EXCEPTION 'Student progress is not confirmed' USING ERRCODE='PT412'; END IF;
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id;
 PERFORM set_config('pp.material_switch_request',p_request_id::text,true);
 IF p_kind='revision' THEN
  result:=public.apply_active_lesson_revision(s.id,s.material_snapshot_id,p_revision,p_reset_exercise_ids);
 ELSIF p_kind='material' THEN
  PERFORM public.change_calendar_live_material(s.id,p_material_plan_id,p_material_version_id);
  SELECT material_snapshot_id INTO result FROM public.live_sessions WHERE id=s.id;
 ELSE RAISE EXCEPTION 'Invalid material switch' USING ERRCODE='22023'; END IF;
 DELETE FROM public.live_material_switch_requests WHERE session_id=s.id AND request_id=p_request_id;
 PERFORM set_config('pp.material_switch_request','',true);
 RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_active_material_switch(),public.live_material_switch_student(uuid,uuid,uuid,uuid,uuid,uuid,bigint),public.begin_live_material_switch(uuid,uuid),public.live_material_switch_ready(uuid,uuid),public.cancel_live_material_switch(uuid,uuid),public.commit_live_material_switch(uuid,uuid,text,integer,text[],uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.live_material_switch_student(uuid,uuid,uuid,uuid,uuid,uuid,bigint) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.begin_live_material_switch(uuid,uuid),public.live_material_switch_ready(uuid,uuid),public.cancel_live_material_switch(uuid,uuid),public.commit_live_material_switch(uuid,uuid,text,integer,text[],uuid,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
