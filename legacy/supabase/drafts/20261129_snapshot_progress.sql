-- Draft: requires independent snapshot foundation. No legacy progress changes.
BEGIN;
CREATE TABLE public.live_snapshot_progress (
 session_id uuid NOT NULL,
 snapshot_id uuid NOT NULL,
 student_id uuid NOT NULL,
 state jsonb NOT NULL DEFAULT '{"answers":{},"position":null,"passed":[]}'::jsonb,
 revision bigint NOT NULL DEFAULT 0,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(session_id,snapshot_id,student_id),
 FOREIGN KEY(session_id,snapshot_id) REFERENCES public.live_material_snapshots(session_id,id) ON DELETE CASCADE,
 FOREIGN KEY(session_id,student_id) REFERENCES public.live_session_participants(session_id,student_id) ON DELETE CASCADE,
 CHECK(jsonb_typeof(state)='object' AND octet_length(state::text)<=2000000)
);
ALTER TABLE public.live_snapshot_progress ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_snapshot_progress FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.access_snapshot_progress(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_access_token uuid,p_write boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.live_sessions s
 JOIN public.live_material_snapshots m ON m.session_id=s.id AND m.id=p_snapshot_id AND m.teacher_id=s.teacher_id
 JOIN public.live_session_participants lp ON lp.session_id=s.id AND lp.student_id=p_student_id
 JOIN public.students st ON st.id=lp.student_id AND st.teacher_id=s.teacher_id
 WHERE s.id=p_session_id AND NOT st.archived
 AND (NOT p_write OR (s.status='active' AND s.material_snapshot_id=m.id))
 FOR SHARE OF s,m,lp,st;
 IF NOT FOUND THEN RETURN false; END IF;
 IF p_access_token IS NULL THEN
 RETURN EXISTS(SELECT 1 FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid());
 END IF;
 PERFORM 1 FROM public.student_portal_access a JOIN public.students st ON st.id=a.student_id AND st.teacher_id=a.teacher_id
 WHERE a.student_id=p_student_id AND a.access_token=p_access_token AND NOT st.archived FOR SHARE OF a;
 RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.access_snapshot_progress(uuid,uuid,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.get_snapshot_progress(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_access_token uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v jsonb;
BEGIN
 IF NOT public.access_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token,false) THEN RAISE EXCEPTION 'Progress unavailable' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('state',state,'revision',revision) INTO v FROM public.live_snapshot_progress WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id;
 RETURN coalesce(v,'{"state":{"answers":{},"position":null,"passed":[]},"revision":0}'::jsonb);
END;
$$;
CREATE FUNCTION public.save_snapshot_progress(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_revision bigint,p_state jsonb,p_access_token uuid DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v bigint;
BEGIN
 IF NOT public.access_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token,true) THEN RAISE EXCEPTION 'Progress unavailable' USING ERRCODE='42501'; END IF;
 IF p_state IS NULL OR jsonb_typeof(p_state) IS DISTINCT FROM 'object' OR jsonb_typeof(p_state->'answers') IS DISTINCT FROM 'object' OR jsonb_typeof(p_state->'passed') IS DISTINCT FROM 'array' OR NOT (p_state ? 'position') OR jsonb_typeof(p_state->'position') NOT IN ('null','string') OR octet_length(p_state::text)>2000000 OR p_revision IS NULL OR p_revision<0 THEN RAISE EXCEPTION 'Invalid progress' USING ERRCODE='22023'; END IF;
 INSERT INTO public.live_snapshot_progress(session_id,snapshot_id,student_id) VALUES(p_session_id,p_snapshot_id,p_student_id) ON CONFLICT DO NOTHING;
 UPDATE public.live_snapshot_progress SET state=CASE WHEN p_access_token IS NULL
 THEN jsonb_set(p_state,'{position}',coalesce(state->'position','null'::jsonb))
 ELSE p_state END,revision=revision+1,updated_at=now()
 WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id AND revision=p_revision RETURNING revision INTO v;
 IF v IS NULL THEN RAISE EXCEPTION 'Progress revision conflict' USING ERRCODE='PT409'; END IF;
 RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.get_snapshot_progress(uuid,uuid,uuid,uuid),public.save_snapshot_progress(uuid,uuid,uuid,bigint,jsonb,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_snapshot_progress(uuid,uuid,uuid,uuid),public.save_snapshot_progress(uuid,uuid,uuid,bigint,jsonb,uuid) TO anon,authenticated;
COMMIT;
-- Pending: validate exercise keys against snapshot, role-specific position semantics,
-- atomic reset RPC, frontend conflict reconciliation, lock-order tests and private transport.
-- No cross-session continuation yet. Do not apply before integration review.
