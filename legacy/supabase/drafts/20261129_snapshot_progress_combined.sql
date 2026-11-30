-- Apply only after the staging checks in docs/snapshot-progress-rollout.md.
BEGIN;

CREATE TABLE public.live_material_snapshots (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 session_id uuid NOT NULL REFERENCES public.live_sessions(id) ON DELETE CASCADE,
 teacher_id uuid NOT NULL,
 source_plan_id uuid NOT NULL,
 source_revision integer NOT NULL,
 source_version_id uuid,
 body jsonb NOT NULL CHECK (jsonb_typeof(body)='object'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(session_id,id)
);
ALTER TABLE public.live_material_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_material_snapshots FROM PUBLIC,anon,authenticated;
ALTER TABLE public.live_sessions ADD COLUMN material_snapshot_id uuid;
ALTER TABLE public.live_sessions ADD CONSTRAINT live_sessions_snapshot_fk
 FOREIGN KEY(id,material_snapshot_id) REFERENCES public.live_material_snapshots(session_id,id);
CREATE FUNCTION public.capture_live_material_snapshot(p_session_id uuid,p_plan_id uuid,p_version_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; v_id uuid;
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND status IN ('ready','active') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Session unavailable' USING ERRCODE='42501'; END IF;
 IF s.material_snapshot_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.live_material_snapshots WHERE id=s.material_snapshot_id AND source_plan_id=p_plan_id AND source_version_id IS NOT DISTINCT FROM p_version_id) THEN
 RETURN s.material_snapshot_id;
 END IF;
 SELECT id INTO v_id FROM public.live_material_snapshots WHERE session_id=s.id AND teacher_id=s.teacher_id AND source_plan_id=p_plan_id AND source_version_id IS NOT DISTINCT FROM p_version_id ORDER BY created_at DESC LIMIT 1;
 IF v_id IS NULL THEN
 INSERT INTO public.live_material_snapshots(session_id,teacher_id,source_plan_id,source_revision,source_version_id,body)
 SELECT s.id,p.teacher_id,p.id,p.revision,p_version_id,CASE WHEN p_version_id IS NULL THEN p.body ELSE v.body END
 FROM public.teaching_lesson_plans p LEFT JOIN public.teaching_lesson_versions v ON v.id=p_version_id AND v.plan_id=p.id AND v.teacher_id=p.teacher_id
 WHERE p.id=p_plan_id AND p.teacher_id=s.teacher_id AND (p_version_id IS NULL OR v.id IS NOT NULL) RETURNING id INTO v_id;
 END IF;
 IF v_id IS NULL THEN RAISE EXCEPTION 'Material unavailable' USING ERRCODE='42501'; END IF;
 UPDATE public.live_sessions SET material_snapshot_id=v_id WHERE id=s.id;
 RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.capture_live_material_snapshot(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.get_teacher_live_snapshot(p_session_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('id',m.id,'source_plan_id',m.source_plan_id,'body',m.body,
 'status',s.status,'participants',(SELECT coalesce(jsonb_agg(st.id ORDER BY st.id),'[]'::jsonb)
 FROM public.live_session_participants lp JOIN public.students st ON st.id=lp.student_id AND st.teacher_id=s.teacher_id
 WHERE lp.session_id=s.id AND NOT st.archived))
 FROM public.live_sessions s JOIN public.live_material_snapshots m ON m.session_id=s.id AND m.id=s.material_snapshot_id AND m.teacher_id=s.teacher_id
 WHERE s.id=p_session_id AND s.teacher_id=auth.uid();
$$;
REVOKE ALL ON FUNCTION public.get_teacher_live_snapshot(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_teacher_live_snapshot(uuid) TO authenticated;

-- Snapshot capture and session activation share one transaction.
CREATE OR REPLACE FUNCTION public.start_calendar_live_session(p_session_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE;
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND status IN ('ready','active') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Session not found, unauthorized, or completed'; END IF;
 IF s.material_snapshot_id IS NULL AND s.material_plan_id IS NOT NULL THEN
 PERFORM public.capture_live_material_snapshot(s.id,s.material_plan_id,s.material_version_id);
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
 PERFORM public.capture_live_material_snapshot(s.id,p_material_plan_id,p_material_version_id);
 ELSE
 UPDATE public.live_sessions SET material_snapshot_id=NULL WHERE id=s.id;
 END IF;
 UPDATE public.live_sessions SET material_plan_id=p_material_plan_id,material_version_id=p_material_version_id,updated_at=now() WHERE id=s.id;
END;
$$;
CREATE OR REPLACE FUNCTION public.get_public_student_lesson_material(p_student_id uuid,p_calendar_lesson_id bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('session_id',s.id,'status',s.status,'snapshot_id',m.id,
 'title',coalesce(src.body->>'title','Lesson'),
 'plan',jsonb_set(src.body-'teacherNote'-'privateNotes','{blocks}',coalesce((
 SELECT jsonb_agg((b-'teacherNote'-'privateNotes') || jsonb_build_object('items',coalesce((
 SELECT jsonb_agg(i-'privateNotes'-'teacherNote' ORDER BY item_order) FROM jsonb_array_elements(coalesce(b->'items','[]'::jsonb)) WITH ORDINALITY AS item(i,item_order)
 ),'[]'::jsonb)) ORDER BY block_order)
 FROM jsonb_array_elements(coalesce(src.body->'blocks','[]'::jsonb)) WITH ORDINALITY AS block(b,block_order)
 WHERE coalesce((b->>'hiddenFromStudent')::boolean,false)=false
 ),'[]'::jsonb)))
 FROM public.live_sessions s
 JOIN public.lessons l ON l.id=s.calendar_lesson_id AND l.teacher_id=s.teacher_id
 JOIN public.students st ON st.id=p_student_id AND st.teacher_id=s.teacher_id
 LEFT JOIN public.live_material_snapshots m ON m.id=s.material_snapshot_id AND m.session_id=s.id AND m.teacher_id=s.teacher_id
 LEFT JOIN public.teaching_lesson_plans p ON p.id=s.material_plan_id AND p.teacher_id=s.teacher_id
 LEFT JOIN public.teaching_lesson_versions v ON v.id=s.material_version_id AND v.plan_id=p.id AND v.teacher_id=s.teacher_id
 CROSS JOIN LATERAL (SELECT CASE WHEN s.material_snapshot_id IS NOT NULL THEN m.body ELSE coalesce(v.body,p.body) END AS body) src
 WHERE st.id=p_student_id AND NOT st.archived AND l.id=p_calendar_lesson_id AND (s.status='active' OR (m.id IS NOT NULL AND s.started_at IS NOT NULL)) AND src.body IS NOT NULL
 AND (m.id IS NULL OR EXISTS(SELECT 1 FROM public.live_session_participants lp WHERE lp.session_id=s.id AND lp.student_id=st.id))
 AND (l.student_id=st.id OR EXISTS(SELECT 1 FROM public.lesson_members lm WHERE lm.lesson_id=l.id AND lm.student_id=st.id));
$$;
REVOKE ALL ON FUNCTION public.start_calendar_live_session(uuid),public.change_calendar_live_material(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.start_calendar_live_session(uuid),public.change_calendar_live_material(uuid,uuid,uuid) TO authenticated;
-- Preserve production client-side grading fields (expected, answer, correctAnswer).
-- Teacher-only notes and hidden blocks remain excluded. Existing reader grants unchanged.

-- Snapshots retain the selected version body, or the draft body when no version is selected.
-- Do not apply until frontend reads snapshots and existing session behavior is tested.
-- Existing active sessions without snapshots are not historically reconstructible.
-- Asset retention and snapshot-scoped progress are separate prerequisites.


-- Draft: requires independent snapshot foundation. No legacy progress changes.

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
 AND EXISTS(SELECT 1 FROM public.lessons l WHERE l.id=s.calendar_lesson_id AND l.teacher_id=s.teacher_id
   AND (l.student_id=st.id OR EXISTS(SELECT 1 FROM public.lesson_members lm WHERE lm.lesson_id=l.id AND lm.student_id=st.id)))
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
-- Only carry progress across finished calendar lessons with identical material.
CREATE FUNCTION public.previous_snapshot_state(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT progress.state
 FROM public.live_sessions current_session
 JOIN public.live_material_snapshots current_material
   ON current_material.session_id=current_session.id AND current_material.id=p_snapshot_id
 JOIN public.live_material_snapshots previous_material
   ON previous_material.teacher_id=current_session.teacher_id
   AND previous_material.source_plan_id=current_material.source_plan_id
   AND previous_material.source_version_id IS NOT DISTINCT FROM current_material.source_version_id
   AND previous_material.body=current_material.body
 JOIN public.live_sessions previous_session ON previous_session.id=previous_material.session_id
 JOIN public.live_snapshot_progress progress
   ON progress.session_id=previous_session.id AND progress.snapshot_id=previous_material.id
   AND progress.student_id=p_student_id AND progress.revision>0
 WHERE current_session.id=p_session_id
   AND previous_session.teacher_id=current_session.teacher_id
   AND previous_session.calendar_lesson_id<>current_session.calendar_lesson_id
   AND previous_session.status='completed'
   AND previous_session.started_at<current_session.started_at
 ORDER BY previous_session.started_at DESC,progress.updated_at DESC,previous_material.id
 LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.previous_snapshot_state(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.get_snapshot_progress(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_access_token uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v jsonb;
BEGIN
 IF NOT public.access_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token,false) THEN RAISE EXCEPTION 'Progress unavailable' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('state',state,'revision',revision) INTO v FROM public.live_snapshot_progress WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id;
 RETURN coalesce(v,jsonb_build_object('state',coalesce(public.previous_snapshot_state(p_session_id,p_snapshot_id,p_student_id),
   '{"answers":{},"position":null,"passed":[]}'::jsonb),'revision',0));
END;
$$;
CREATE FUNCTION public.save_snapshot_progress(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_revision bigint,p_state jsonb,p_access_token uuid DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v bigint;
BEGIN
 PERFORM 1 FROM public.live_sessions WHERE id=p_session_id FOR SHARE;
 IF NOT public.access_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token,true) THEN RAISE EXCEPTION 'Progress unavailable' USING ERRCODE='42501'; END IF;
 IF p_state IS NULL OR jsonb_typeof(p_state) IS DISTINCT FROM 'object' OR jsonb_typeof(p_state->'answers') IS DISTINCT FROM 'object' OR jsonb_typeof(p_state->'passed') IS DISTINCT FROM 'array' OR NOT (p_state ? 'position') OR jsonb_typeof(p_state->'position') NOT IN ('null','string') OR octet_length(p_state::text)>2000000 OR p_revision IS NULL OR p_revision<0 THEN RAISE EXCEPTION 'Invalid progress' USING ERRCODE='22023'; END IF;
 INSERT INTO public.live_snapshot_progress(session_id,snapshot_id,student_id,state)
 VALUES(p_session_id,p_snapshot_id,p_student_id,coalesce(public.previous_snapshot_state(p_session_id,p_snapshot_id,p_student_id),
  '{"answers":{},"position":null,"passed":[]}'::jsonb))
 ON CONFLICT DO NOTHING;
 UPDATE public.live_snapshot_progress SET state=CASE WHEN p_access_token IS NULL
 THEN jsonb_set(jsonb_set(p_state,'{position}',coalesce(state->'position','null'::jsonb)),'{passed}',coalesce(state->'passed','[]'::jsonb))
 ELSE p_state END,revision=revision+1,updated_at=now()
 WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id AND revision=p_revision RETURNING revision INTO v;
 IF v IS NULL THEN RAISE EXCEPTION 'Progress revision conflict' USING ERRCODE='PT409'; END IF;
 RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.get_snapshot_progress(uuid,uuid,uuid,uuid),public.save_snapshot_progress(uuid,uuid,uuid,bigint,jsonb,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_snapshot_progress(uuid,uuid,uuid,uuid),public.save_snapshot_progress(uuid,uuid,uuid,bigint,jsonb,uuid) TO anon,authenticated;

CREATE TABLE public.live_snapshot_finish_ack (
 session_id uuid NOT NULL,
 snapshot_id uuid NOT NULL,
 student_id uuid NOT NULL,
 revision bigint NOT NULL CHECK (revision>=0),
 PRIMARY KEY(session_id,snapshot_id,student_id),
 FOREIGN KEY(session_id,snapshot_id) REFERENCES public.live_material_snapshots(session_id,id) ON DELETE CASCADE,
 FOREIGN KEY(session_id,student_id) REFERENCES public.live_session_participants(session_id,student_id) ON DELETE CASCADE
);
ALTER TABLE public.live_snapshot_finish_ack ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_snapshot_finish_ack FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.acknowledge_snapshot_finish(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_revision bigint,p_access_token uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_revision bigint;
BEGIN
 PERFORM 1 FROM public.live_sessions WHERE id=p_session_id FOR UPDATE;
 IF p_access_token IS NULL OR NOT public.access_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token,true) THEN
  RAISE EXCEPTION 'Progress unavailable' USING ERRCODE='42501';
 END IF;
 SELECT revision INTO v_revision FROM public.live_snapshot_progress WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id;
 IF coalesce(v_revision,0) IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'Progress revision conflict' USING ERRCODE='PT409'; END IF;
 INSERT INTO public.live_snapshot_finish_ack VALUES(p_session_id,p_snapshot_id,p_student_id,p_revision)
 ON CONFLICT(session_id,snapshot_id,student_id) DO UPDATE SET revision=excluded.revision;
END;
$$;
REVOKE ALL ON FUNCTION public.acknowledge_snapshot_finish(uuid,uuid,uuid,bigint,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.acknowledge_snapshot_finish(uuid,uuid,uuid,bigint,uuid) TO anon,authenticated;
-- Finish is independent of calendar/finance. Both RPCs are teacher-only.
-- Revision checks protect confirmed writes, not offline browser drafts.
CREATE FUNCTION public.get_snapshot_finish_state(p_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; v_revisions jsonb;
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND material_snapshot_id IS NOT NULL AND status IN ('active','completed') FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Session unavailable' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_object_agg(lp.student_id::text,coalesce(p.revision,0)),'{}'::jsonb) INTO v_revisions
 FROM public.live_session_participants lp
 JOIN public.students st ON st.id=lp.student_id AND st.teacher_id=s.teacher_id AND NOT st.archived
 LEFT JOIN public.live_snapshot_progress p ON p.session_id=s.id AND p.snapshot_id=s.material_snapshot_id AND p.student_id=lp.student_id
 WHERE lp.session_id=s.id;
 RETURN jsonb_build_object('snapshot_id',s.material_snapshot_id,'status',s.status,'revisions',v_revisions);
END;
$$;
REVOKE ALL ON FUNCTION public.get_snapshot_finish_state(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_snapshot_finish_state(uuid) TO authenticated;

CREATE FUNCTION public.finish_calendar_live_session(p_session_id uuid,p_snapshot_id uuid,p_revisions jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; v_revisions jsonb;
BEGIN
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
 IF v_revisions='{}'::jsonb OR EXISTS (
  SELECT 1 FROM jsonb_each_text(v_revisions) r
  WHERE NOT EXISTS (SELECT 1 FROM public.live_snapshot_finish_ack a
   WHERE a.session_id=s.id AND a.snapshot_id=s.material_snapshot_id AND a.student_id=r.key::uuid AND a.revision=r.value::bigint)
 ) THEN RAISE EXCEPTION 'Student confirmation required' USING ERRCODE='PT412'; END IF;
 UPDATE public.live_sessions SET status='completed',ended_at=coalesce(ended_at,now()),updated_at=now() WHERE id=s.id;
END;
$$;
REVOKE ALL ON FUNCTION public.finish_calendar_live_session(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_calendar_live_session(uuid,uuid,jsonb) TO authenticated;

-- Reset uses the same revision-checked save as other answer edits.
NOTIFY pgrst, 'reload schema';
COMMIT;
