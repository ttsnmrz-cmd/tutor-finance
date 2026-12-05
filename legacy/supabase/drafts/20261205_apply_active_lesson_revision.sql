-- #328: explicit, revision-checked refresh of an active session's source material.
-- Staging first. Existing snapshots and assigned homework remain immutable.
BEGIN;
CREATE FUNCTION public.apply_active_lesson_revision(p_session_id uuid,p_expected_snapshot_id uuid,p_expected_revision integer)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; old public.live_material_snapshots%ROWTYPE;
 p public.teaching_lesson_plans%ROWTYPE; next_id uuid;
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active lesson unavailable' USING ERRCODE='42501'; END IF;
 IF s.material_snapshot_id IS DISTINCT FROM p_expected_snapshot_id THEN RAISE EXCEPTION 'Lesson material changed; reopen the editor' USING ERRCODE='PT409'; END IF;
 SELECT * INTO old FROM public.live_material_snapshots WHERE id=s.material_snapshot_id AND session_id=s.id AND teacher_id=s.teacher_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Snapshot unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM public.teaching_lesson_plans WHERE id=old.source_plan_id AND teacher_id=s.teacher_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Source material unavailable' USING ERRCODE='42501'; END IF;
 IF p.revision IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'Material revision changed; reopen the editor' USING ERRCODE='PT409'; END IF;
 IF old.body=p.body THEN RETURN old.id; END IF;
 -- The first release intentionally refuses incompatible saved work rather than silently resetting it.
 -- Answer keys are block-id-prefixed. A changed answered/passed block is not safe to migrate.
 IF EXISTS (
  SELECT 1 FROM public.live_snapshot_progress q
  CROSS JOIN LATERAL (
   SELECT split_part(k,':',1) AS block_id FROM jsonb_object_keys(q.state->'answers') k
   UNION SELECT jsonb_array_elements_text(q.state->'passed')
  ) used
  WHERE q.session_id=s.id AND q.snapshot_id=old.id
  AND NOT EXISTS (
   SELECT 1 FROM jsonb_array_elements(old.body->'blocks') a
   JOIN jsonb_array_elements(p.body->'blocks') b ON b->>'id'=a->>'id' AND b=a
   WHERE a->>'id'=used.block_id
  )
 ) THEN RAISE EXCEPTION 'An answered exercise changed; saved work is protected' USING ERRCODE='PT422'; END IF;
 -- A new immutable snapshot is deliberately distinct, even if an earlier revision had identical content.
 INSERT INTO public.live_material_snapshots(session_id,teacher_id,source_plan_id,source_revision,source_version_id,body)
 VALUES(s.id,s.teacher_id,p.id,p.revision,NULL,p.body) RETURNING id INTO next_id;
 INSERT INTO public.live_snapshot_progress(session_id,snapshot_id,student_id,state,revision)
 SELECT q.session_id,next_id,q.student_id,
 jsonb_set(q.state,'{position}',CASE WHEN EXISTS(
  SELECT 1 FROM jsonb_array_elements(p.body->'blocks') b WHERE b->>'id'=q.state->>'position' AND NOT coalesce((b->>'hiddenFromStudent')::boolean,false)
 ) THEN q.state->'position' ELSE 'null'::jsonb END),1
 FROM public.live_snapshot_progress q WHERE q.session_id=s.id AND q.snapshot_id=old.id;
 UPDATE public.live_sessions SET material_snapshot_id=next_id,material_plan_id=p.id,material_version_id=NULL,updated_at=now() WHERE id=s.id;
 RETURN next_id;
END;
$$;
REVOKE ALL ON FUNCTION public.apply_active_lesson_revision(uuid,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_active_lesson_revision(uuid,uuid,integer) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
