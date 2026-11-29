-- Draft, not applied. Requires coordinated teacher/student loading before activation.
BEGIN;
CREATE TABLE public.live_material_snapshots (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 session_id uuid NOT NULL REFERENCES public.live_sessions(id) ON DELETE CASCADE,
 teacher_id uuid NOT NULL,
 source_plan_id uuid NOT NULL,
 source_revision integer NOT NULL,
 body jsonb NOT NULL CHECK (jsonb_typeof(body)='object'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(session_id,id)
);
ALTER TABLE public.live_material_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_material_snapshots FROM PUBLIC,anon,authenticated;
ALTER TABLE public.live_sessions ADD COLUMN material_snapshot_id uuid;
ALTER TABLE public.live_sessions ADD CONSTRAINT live_sessions_snapshot_fk
 FOREIGN KEY(id,material_snapshot_id) REFERENCES public.live_material_snapshots(session_id,id);
CREATE FUNCTION public.capture_live_material_snapshot(p_session_id uuid,p_plan_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; v_id uuid;
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND status IN ('ready','active') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Session unavailable' USING ERRCODE='42501'; END IF;
 IF s.material_snapshot_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.live_material_snapshots WHERE id=s.material_snapshot_id AND source_plan_id=p_plan_id) THEN
 RETURN s.material_snapshot_id;
 END IF;
 SELECT id INTO v_id FROM public.live_material_snapshots WHERE session_id=s.id AND teacher_id=s.teacher_id AND source_plan_id=p_plan_id ORDER BY created_at DESC LIMIT 1;
 IF v_id IS NULL THEN
 INSERT INTO public.live_material_snapshots(session_id,teacher_id,source_plan_id,source_revision,body)
 SELECT s.id,p.teacher_id,p.id,p.revision,p.body FROM public.teaching_lesson_plans p WHERE p.id=p_plan_id AND p.teacher_id=s.teacher_id RETURNING id INTO v_id;
 END IF;
 IF v_id IS NULL THEN RAISE EXCEPTION 'Material unavailable' USING ERRCODE='42501'; END IF;
 UPDATE public.live_sessions SET material_snapshot_id=v_id WHERE id=s.id;
 RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.capture_live_material_snapshot(uuid,uuid) FROM PUBLIC,anon,authenticated;
-- Internal only until atomic start/change RPC integration is reviewed.
CREATE FUNCTION public.get_teacher_live_snapshot(p_session_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('id',m.id,'source_plan_id',m.source_plan_id,'body',m.body)
 FROM public.live_sessions s JOIN public.live_material_snapshots m ON m.session_id=s.id AND m.id=s.material_snapshot_id AND m.teacher_id=s.teacher_id
 WHERE s.id=p_session_id AND s.teacher_id=auth.uid();
$$;
REVOKE ALL ON FUNCTION public.get_teacher_live_snapshot(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_teacher_live_snapshot(uuid) TO authenticated;
COMMIT;
-- Pending: atomic start/change integration, student sanitized reader, snapshot-scoped progress,
-- deletion lifecycle tests, asset retention, existing session compatibility and frontend rollout.
