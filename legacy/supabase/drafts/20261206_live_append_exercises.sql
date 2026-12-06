-- DRAFT: stage and verify before production. Additive lesson revisions only.
-- The original snapshot and every previous revision stay immutable. The
-- snapshot identity is deliberately stable so pending progress writes remain valid.
BEGIN;
CREATE TABLE public.live_material_append_revisions (
 session_id uuid NOT NULL,
 snapshot_id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision>0),
 source_revision integer NOT NULL,
 added_blocks jsonb NOT NULL CHECK(jsonb_typeof(added_blocks)='array'),
 added_stages jsonb NOT NULL CHECK(jsonb_typeof(added_stages)='array'),
 added_count integer NOT NULL CHECK(added_count>0 AND added_count=jsonb_array_length(added_blocks)),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(snapshot_id,revision),
 FOREIGN KEY(session_id,snapshot_id) REFERENCES public.live_material_snapshots(session_id,id) ON DELETE CASCADE
);
ALTER TABLE public.live_material_append_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_material_append_revisions FROM PUBLIC,anon,authenticated;

-- Internal helper, reached only through the existing authorized material readers.
CREATE FUNCTION public.pp_live_effective_material(p_snapshot_id uuid,p_original jsonb)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 WITH deltas AS MATERIALIZED (
  SELECT revision,added_blocks,added_stages FROM public.live_material_append_revisions WHERE snapshot_id=p_snapshot_id
 )
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM deltas) THEN p_original ELSE
  jsonb_set(jsonb_set(p_original,'{blocks}',(p_original->'blocks')||coalesce((
   SELECT jsonb_agg(b.value ORDER BY d.revision,b.ord) FROM deltas d
   CROSS JOIN LATERAL jsonb_array_elements(d.added_blocks) WITH ORDINALITY AS b(value,ord)
  ),'[]'::jsonb)),'{stages}',(p_original->'stages')||coalesce((
   SELECT jsonb_agg(st.value ORDER BY d.revision,st.ord) FROM deltas d
   CROSS JOIN LATERAL jsonb_array_elements(d.added_stages) WITH ORDINALITY AS st(value,ord)
  ),'[]'::jsonb))
 END;
$$;
REVOKE ALL ON FUNCTION public.pp_live_effective_material(uuid,jsonb) FROM PUBLIC,anon,authenticated;

-- Preserve the actual installed reader, privacy projection, platform guards and ACLs.
-- Abort the entire transaction on unexpected source or owner drift.
DO $$
DECLARE item record; target regprocedure; original text; patched text;
BEGIN
 FOR item IN SELECT * FROM (VALUES
 ('public.get_teacher_live_snapshot(uuid)', $a$'body',m.body$a$, $a$'body',public.pp_live_effective_material(m.id,m.body)$a$),
 ('public.get_public_student_lesson_material(uuid,bigint)', $a$THEN m.body ELSE$a$, $a$THEN public.pp_live_effective_material(m.id,m.body) ELSE$a$),
 ('public.previous_snapshot_state(uuid,uuid,uuid)', $a$previous_material.body=current_material.body$a$, $a$public.pp_live_effective_material(previous_material.id,previous_material.body)=public.pp_live_effective_material(current_material.id,current_material.body)$a$)
 ) AS patches(signature,old_text,new_text)
 LOOP
  target:=to_regprocedure(item.signature);
  IF target IS NULL OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=target AND p.prosecdef AND p.proowner=(SELECT oid FROM pg_roles WHERE rolname=current_user))
  THEN RAISE EXCEPTION 'Unexpected reader owner/security: %',item.signature; END IF;
  original:=replace(pg_get_functiondef(target),chr(13),'');
  IF item.signature='public.get_public_student_lesson_material(uuid,bigint)' AND strpos(original,'public.pp_strip_private_material_notes(')=0 THEN
   RAISE EXCEPTION 'Install the private material note projection before enabling additions'; END IF;
  IF length(original)-length(replace(original,item.old_text,''))<>length(item.old_text)
   OR strpos(original,'pp_live_effective_material')>0 THEN RAISE EXCEPTION 'Reader source drift: %',item.signature; END IF;
  patched:=replace(original,item.old_text,item.new_text);
  EXECUTE patched;
 END LOOP;
END $$;

CREATE FUNCTION public.get_live_append_revision(p_session_id uuid,p_snapshot_id uuid)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result integer;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 IF to_regprocedure('public.platform_teacher_access_mode()') IS NOT NULL THEN
  IF public.platform_teacher_access_mode() IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'Teacher account unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.live_sessions s JOIN public.live_material_snapshots m
  ON m.session_id=s.id AND m.id=s.material_snapshot_id AND m.teacher_id=s.teacher_id
  WHERE s.id=p_session_id AND m.id=p_snapshot_id AND s.teacher_id=auth.uid() AND s.status='active')
 THEN RAISE EXCEPTION 'Active lesson unavailable' USING ERRCODE='42501'; END IF;
 SELECT coalesce(max(revision),0) INTO result FROM public.live_material_append_revisions
 WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.get_live_append_revision(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_live_append_revision(uuid,uuid) TO authenticated;

CREATE FUNCTION public.apply_live_added_exercises(p_session_id uuid,p_snapshot_id uuid,p_expected_revision integer,p_source_revision integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; m public.live_material_snapshots%ROWTYPE;
 current_body jsonb; source_body jsonb; added jsonb; new_stages jsonb;
 current_revision integer; added_count integer;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 IF to_regprocedure('public.platform_teacher_access_mode()') IS NOT NULL THEN
  IF public.platform_teacher_access_mode() IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'Teacher account unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 -- Serializes with material switching, progress writes and lesson completion.
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active lesson unavailable' USING ERRCODE='42501'; END IF;
 IF s.material_snapshot_id IS DISTINCT FROM p_snapshot_id THEN RAISE EXCEPTION 'Lesson material changed' USING ERRCODE='PT409'; END IF;
 SELECT * INTO m FROM public.live_material_snapshots WHERE id=p_snapshot_id AND session_id=s.id AND teacher_id=s.teacher_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Snapshot unavailable' USING ERRCODE='42501'; END IF;
 SELECT coalesce(max(revision),0) INTO current_revision FROM public.live_material_append_revisions
 WHERE session_id=s.id AND snapshot_id=m.id;
 IF current_revision IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'Lesson revision changed' USING ERRCODE='PT409'; END IF;
 SELECT p.body INTO source_body FROM public.teaching_lesson_plans p
 WHERE p.id=m.source_plan_id AND p.teacher_id=s.teacher_id AND p.revision=p_source_revision FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Source material revision changed or unavailable' USING ERRCODE='PT409'; END IF;
 current_body:=public.pp_live_effective_material(m.id,m.body);
 IF jsonb_typeof(current_body->'blocks') IS DISTINCT FROM 'array' OR jsonb_typeof(source_body->'blocks') IS DISTINCT FROM 'array'
 OR jsonb_typeof(current_body->'stages') IS DISTINCT FROM 'array' OR jsonb_typeof(source_body->'stages') IS DISTINCT FROM 'array'
 THEN RAISE EXCEPTION 'Invalid material structure' USING ERRCODE='22023'; END IF;

 -- IDs must be unique and nonempty. No ambiguous matching, even on hidden blocks.
 IF EXISTS(
  SELECT 1 FROM (VALUES (current_body->'blocks'),(source_body->'blocks'),(current_body->'stages'),(source_body->'stages')) AS arrays(items)
  WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(arrays.items) AS e(value)
   WHERE jsonb_typeof(e.value->'id') IS DISTINCT FROM 'string' OR btrim(e.value->>'id')='')
  OR (SELECT count(*) FROM jsonb_array_elements(arrays.items))<>(SELECT count(DISTINCT e.value->>'id') FROM jsonb_array_elements(arrays.items) AS e(value))
 ) THEN RAISE EXCEPTION 'Invalid or duplicate material IDs' USING ERRCODE='22023'; END IF;

 -- Reject malformed new visible lesson blocks instead of silently omitting them.
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(source_body->'blocks') AS b(value)
  WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(current_body->'blocks') AS old(value) WHERE old.value->>'id'=b.value->>'id')
   AND coalesce(b.value->>'scope','lesson')<>'homework'
   AND NOT coalesce((b.value->>'hiddenFromStudent')::boolean,false)
   AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(source_body->'stages') AS st(value) WHERE st.value->>'id'=b.value->>'stage'))
 THEN RAISE EXCEPTION 'New lesson exercise has no valid section' USING ERRCODE='22023'; END IF;

 -- Existing blocks, section metadata, order, and all answer semantics are untouched.
 -- New visible lesson blocks are appended in source order within each section;
 -- a new section is added only when it contains a new visible lesson block.
 -- Never merge a new block into a previously completed combined exercise.
 WITH candidate AS (
  SELECT b.value AS block,b.ord,st.value AS stage,old_st.value AS old_stage
  FROM jsonb_array_elements(source_body->'blocks') WITH ORDINALITY AS b(value,ord)
  JOIN LATERAL (SELECT value FROM jsonb_array_elements(source_body->'stages') AS x(value) WHERE value->>'id'=b.value->>'stage') st ON true
  LEFT JOIN LATERAL (SELECT value FROM jsonb_array_elements(current_body->'stages') AS x(value) WHERE value->>'id'=b.value->>'stage') old_st ON true
  WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(current_body->'blocks') AS x(value) WHERE value->>'id'=b.value->>'id')
   AND coalesce(b.value->>'scope','lesson')<>'homework'
   AND NOT coalesce((b.value->>'hiddenFromStudent')::boolean,false)
   AND NOT coalesce((st.value->>'homework')::boolean,false)
   AND NOT coalesce((old_st.value->>'homework')::boolean,false)
 )
 SELECT coalesce(jsonb_agg(CASE WHEN block->'joinPrevious'='true'::jsonb THEN jsonb_set(block,'{joinPrevious}','false'::jsonb) ELSE block END ORDER BY ord),'[]'::jsonb)
 INTO added FROM candidate;
 added_count:=jsonb_array_length(added);
 IF added_count=0 THEN RETURN jsonb_build_object('revision',current_revision,'added',0); END IF;
 SELECT coalesce(jsonb_agg(st.value ORDER BY st.ord),'[]'::jsonb) INTO new_stages
 FROM jsonb_array_elements(source_body->'stages') WITH ORDINALITY AS st(value,ord)
 WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(current_body->'stages') AS old(value) WHERE old.value->>'id'=st.value->>'id')
 AND EXISTS(SELECT 1 FROM jsonb_array_elements(added) AS b(value) WHERE b.value->>'stage'=st.value->>'id');

 -- Store only the appended delta, not another full copy of the lesson.
 INSERT INTO public.live_material_append_revisions(session_id,snapshot_id,revision,source_revision,added_blocks,added_stages,added_count)
 VALUES(s.id,m.id,current_revision+1,p_source_revision,added,new_stages,added_count);
 -- No changes to the original snapshot, progress rows/revisions, participant IDs,
 -- notes, homework, session timing or completion state.
 RETURN jsonb_build_object('revision',current_revision+1,'added',added_count);
END $$;
REVOKE ALL ON FUNCTION public.apply_live_added_exercises(uuid,uuid,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_live_added_exercises(uuid,uuid,integer,integer) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
