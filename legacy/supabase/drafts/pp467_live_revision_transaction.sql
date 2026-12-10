-- #467 PRIVATE TRANSACTION CANDIDATE. Not a deployment migration.
-- Depends on pp467_live_revision_core.sql. No client EXECUTE grants.
-- Reader integration, retired operation acknowledgement and browser integration
-- must be complete before this writer may be enabled for an actual lesson.
BEGIN;
CREATE TABLE public.pp467_live_revisions (
 session_id uuid NOT NULL,
 snapshot_id uuid NOT NULL,
 generation integer NOT NULL CHECK(generation>0),
 operation_id uuid NOT NULL,
 source_base_revision integer NOT NULL,
 source_revision integer NOT NULL,
 requested_body jsonb NOT NULL,
 effective_body jsonb NOT NULL,
 identity_map jsonb NOT NULL,
 retired jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(snapshot_id,generation),
 UNIQUE(snapshot_id,operation_id),
 FOREIGN KEY(session_id,snapshot_id) REFERENCES public.live_material_snapshots(session_id,id) ON DELETE CASCADE
);
ALTER TABLE public.pp467_live_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pp467_live_revisions FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.pp467_save_revision_private(
 p_session_id uuid,p_snapshot_id uuid,p_expected_generation integer,
 p_source_revision integer,p_body jsonb,p_operation_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
 s public.live_sessions%ROWTYPE; m public.live_material_snapshots%ROWTYPE;
 source public.teaching_lesson_plans%ROWTYPE; previous public.pp467_live_revisions%ROWTYPE;
 receipt public.pp467_live_revisions%ROWTYPE; effective jsonb; mapping jsonb; planned jsonb;
 next_ids jsonb; generation integer; changed boolean;
BEGIN
 IF auth.uid() IS NULL OR public.platform_teacher_access_mode() IS DISTINCT FROM 'active'
 THEN RAISE EXCEPTION 'Teacher account unavailable' USING ERRCODE='42501'; END IF;
 IF p_operation_id IS NULL OR p_expected_generation IS NULL OR p_expected_generation<0
 OR p_source_revision IS NULL OR p_source_revision<1
 OR jsonb_typeof(p_body) IS DISTINCT FROM 'object'
 OR p_body->>'schemaVersion' IS DISTINCT FROM '1'
 OR jsonb_typeof(p_body->'title') IS DISTINCT FROM 'string' OR btrim(p_body->>'title')=''
 OR jsonb_typeof(p_body->'objectives') IS DISTINCT FROM 'array'
 OR octet_length(p_body::text)>33554432
 THEN RAISE EXCEPTION 'Invalid material revision' USING ERRCODE='22023'; END IF;
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active lesson unavailable' USING ERRCODE='42501'; END IF;
 IF s.material_snapshot_id IS DISTINCT FROM p_snapshot_id THEN RAISE EXCEPTION 'Material changed' USING ERRCODE='PT409'; END IF;
 SELECT * INTO STRICT m FROM public.live_material_snapshots WHERE id=p_snapshot_id AND session_id=s.id AND teacher_id=s.teacher_id;
 SELECT * INTO source FROM public.teaching_lesson_plans WHERE id=m.source_plan_id AND teacher_id=s.teacher_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Source unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO previous FROM public.pp467_live_revisions WHERE snapshot_id=m.id ORDER BY generation DESC LIMIT 1;
 generation:=coalesce(previous.generation,0);
 SELECT * INTO receipt FROM public.pp467_live_revisions WHERE snapshot_id=m.id AND operation_id=p_operation_id;
 IF FOUND THEN
  IF receipt.source_base_revision<>p_source_revision OR receipt.generation<>p_expected_generation+1
  OR receipt.requested_body<>p_body THEN RAISE EXCEPTION 'Operation ID already used' USING ERRCODE='22023'; END IF;
  IF receipt.generation<>generation OR source.revision<>receipt.source_revision OR source.body<>p_body
  THEN RAISE EXCEPTION 'Material advanced after save' USING ERRCODE='PT409'; END IF;
  RETURN jsonb_build_object('generation',generation,'sourceRevision',source.revision,'duplicate',true);
 END IF;
 IF generation<>p_expected_generation OR source.revision<>p_source_revision
 THEN RAISE EXCEPTION 'Material revision changed' USING ERRCODE='PT409'; END IF;
 IF generation=0 THEN
  effective:=m.body;
  IF to_regprocedure('public.pp_live_effective_material(uuid,jsonb)') IS NOT NULL THEN
   EXECUTE 'SELECT public.pp_live_effective_material($1,$2)' INTO effective USING m.id,m.body;
  END IF;
  mapping:='{}'::jsonb;
 ELSE effective:=previous.effective_body;mapping:=previous.identity_map; END IF;
 -- A clean return never imports a pre-existing divergent draft into the lesson.
 -- Only explicit changes from the current source are committed.
 IF source.body=p_body THEN RETURN jsonb_build_object('generation',generation,'sourceRevision',source.revision,'duplicate',false); END IF;
 planned:=public.pp467_plan_revision(effective,p_body,mapping);
 changed:=planned->'body' IS DISTINCT FROM effective;
 UPDATE public.teaching_lesson_plans SET body=p_body,revision=revision+1,updated_at=now()
 WHERE id=source.id AND teacher_id=s.teacher_id AND revision=p_source_revision RETURNING * INTO source;
 IF NOT FOUND THEN RAISE EXCEPTION 'Source revision changed' USING ERRCODE='PT409'; END IF;
 INSERT INTO public.pp467_live_revisions(session_id,snapshot_id,generation,operation_id,source_base_revision,source_revision,requested_body,effective_body,identity_map,retired)
 VALUES(s.id,m.id,generation+1,p_operation_id,p_source_revision,source.revision,p_body,planned->'body',planned->'identity',planned->'retired');
 IF changed AND jsonb_array_length(planned->'retired')>0 THEN
  SELECT coalesce(jsonb_agg(b->>'id' ORDER BY ord),'[]'::jsonb) INTO next_ids
  FROM jsonb_array_elements(planned->'body'->'blocks') WITH ORDINALITY AS x(b,ord)
  WHERE coalesce(b->>'hiddenFromStudent','false')<>'true' AND coalesce(b->>'scope','lesson')<>'homework';
  -- For already persisted progress only; inherited state and protocol metadata
  -- need separate integration checks before the writer can be exposed.
  UPDATE public.live_snapshot_progress p
  SET state=public.pp467_reconcile_progress(p.state,planned->'retired',next_ids),
   revision=p.revision+1,updated_at=now()
  WHERE p.session_id=s.id AND p.snapshot_id=m.id
   AND p.state IS DISTINCT FROM public.pp467_reconcile_progress(p.state,planned->'retired',next_ids);
 END IF;
 RETURN jsonb_build_object('generation',generation+1,'sourceRevision',source.revision,'duplicate',false);
END;
$$;
REVOKE ALL ON FUNCTION public.pp467_save_revision_private(uuid,uuid,integer,integer,jsonb,uuid) FROM PUBLIC,anon,authenticated;
COMMIT;
