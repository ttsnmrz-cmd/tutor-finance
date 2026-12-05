-- #328: explicit, revision-checked refresh of an active session's source material.
-- Staging first. Existing snapshots and assigned homework remain immutable.
BEGIN;
CREATE OR REPLACE FUNCTION public.apply_active_lesson_revision(p_session_id uuid,p_expected_snapshot_id uuid,p_expected_revision integer,p_reset_exercise_ids text[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; old public.live_material_snapshots%ROWTYPE;
 p public.teaching_lesson_plans%ROWTYPE; next_id uuid; compatible text[]; changed text[]; affected text[]; approved text[];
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
 -- Preserve answer addresses. Ignore display-only metadata. Grading key edits are
 -- permitted only for renderers whose persisted answers do not depend on the key.
 -- Do not infer identity for reordered/removed index-addressed questions.
 WITH pairs AS (
  SELECT a AS old_block,b AS new_block,a->>'id' AS id
  FROM jsonb_array_elements(old.body->'blocks') a
  JOIN jsonb_array_elements(p.body->'blocks') b ON b->>'id'=a->>'id'
  WHERE NOT coalesce((b->>'hiddenFromStudent')::boolean,false)
 ), normalized AS (
  SELECT *,
   old_block - ARRAY['title','instructions','teacherNote','privateNotes','editorFormatting','minutes','stage','objectives','role','joinPrevious','freeOrdering'] AS old_shape,
   new_block - ARRAY['title','instructions','teacherNote','privateNotes','editorFormatting','minutes','stage','objectives','role','joinPrevious','freeOrdering'] AS new_shape
  FROM pairs
 ), matched AS (
  SELECT *,old_block=new_block OR old_shape=new_shape OR (
   old_shape->>'type'=new_shape->>'type'
   AND old_shape->>'choiceMode' IS NOT DISTINCT FROM new_shape->>'choiceMode'
   AND (
    -- Fixed-index typed gaps: the input addresses do not depend on expected answers.
    (old_shape->>'type'='gaps' AND old_shape->>'choiceMode'='typed'
     AND old_shape-'items'-'content'=new_shape-'items'-'content'
     AND jsonb_array_length(old_shape->'items')=jsonb_array_length(new_shape->'items')
     AND (SELECT count(*) FROM regexp_matches(coalesce(old_shape->>'content',''),'_{2,}','g'))=(SELECT count(*) FROM regexp_matches(coalesce(new_shape->>'content',''),'_{2,}','g'))
     AND (
       old_shape->>'content'=new_shape->>'content'
       OR old_shape->'items'=new_shape->'items'
     )
     AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(old_shape->'items') WITH ORDINALITY a(i,n)
      JOIN jsonb_array_elements(new_shape->'items') WITH ORDINALITY b(i,n) USING(n)
      WHERE a.i-ARRAY['expected','gapSize','editorFormatting'] IS DISTINCT FROM b.i-ARRAY['expected','gapSize','editorFormatting']
     ))
    OR
    -- True/false and single/multi choice retain original option indices, so
    -- changed grading keys are safe when prompts and option order are unchanged.
    ((old_shape->>'type'='true_false' OR (old_shape->>'type'='questions' AND old_shape->>'choiceMode'='single'))
     AND old_shape-'items'=new_shape-'items'
     AND jsonb_array_length(old_shape->'items')=jsonb_array_length(new_shape->'items')
     AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(old_shape->'items') WITH ORDINALITY a(i,n)
      JOIN jsonb_array_elements(new_shape->'items') WITH ORDINALITY b(i,n) USING(n)
      WHERE a.i-ARRAY['expected','choiceAnswerIndex','choiceAnswerIndices','editorFormatting'] IS DISTINCT FROM b.i-ARRAY['expected','choiceAnswerIndex','choiceAnswerIndices','editorFormatting']
     ))
   )
  ) AS safe
  FROM normalized
 )
 SELECT coalesce(array_agg(id) FILTER(WHERE safe),ARRAY[]::text[]),
        coalesce(array_agg(id) FILTER(WHERE old_shape IS DISTINCT FROM new_shape),ARRAY[]::text[])
 INTO compatible,changed FROM matched;
 -- Return only affected exercise IDs, not student answers. Confirm the exact set
 -- again under the session lock, so new affected exercises require fresh consent.
 SELECT coalesce(array_agg(DISTINCT split_part(ans.k,':',1) ORDER BY split_part(ans.k,':',1)),ARRAY[]::text[])
 INTO affected
 FROM public.live_snapshot_progress q
 CROSS JOIN LATERAL jsonb_each(q.state->'answers') AS ans(k,v)
 WHERE q.session_id=s.id AND q.snapshot_id=old.id
 AND NOT (split_part(ans.k,':',1)=ANY(compatible))
 AND split_part(ans.k,':',2) NOT IN ('checked','reset-epoch')
 AND ans.v NOT IN ('null'::jsonb,'{}'::jsonb,'[]'::jsonb,'""'::jsonb);
 IF p_reset_exercise_ids IS NULL OR cardinality(p_reset_exercise_ids)>1000 OR array_position(p_reset_exercise_ids,NULL) IS NOT NULL THEN
  RAISE EXCEPTION 'Invalid reset confirmation' USING ERRCODE='22023';
 END IF;
 SELECT coalesce(array_agg(DISTINCT id ORDER BY id),ARRAY[]::text[]) INTO approved FROM unnest(p_reset_exercise_ids) x(id);
 IF approved IS DISTINCT FROM affected THEN
  RAISE EXCEPTION 'Changed exercises require confirmation' USING ERRCODE='PT422',DETAIL=to_jsonb(affected)::text;
 END IF;
 -- Previous immutable snapshots retain all original answers. The new snapshot
 -- receives only compatible answers and marks, even after explicit confirmation.
 -- A new immutable snapshot is deliberately distinct, even if an earlier revision had identical content.
 INSERT INTO public.live_material_snapshots(session_id,teacher_id,source_plan_id,source_revision,source_version_id,body)
 VALUES(s.id,s.teacher_id,p.id,p.revision,NULL,p.body) RETURNING id INTO next_id;
 INSERT INTO public.live_snapshot_progress(session_id,snapshot_id,student_id,state,revision)
 SELECT q.session_id,next_id,q.student_id,
 jsonb_set(jsonb_set(jsonb_set(q.state,'{answers}',coalesce((
  SELECT jsonb_object_agg(ans.k,ans.v)
  FROM jsonb_each(q.state->'answers') ans(k,v)
  WHERE split_part(ans.k,':',1)=ANY(compatible)
    AND NOT (split_part(ans.k,':',1)=ANY(changed) AND split_part(ans.k,':',2)='checked')
 ),'{}'::jsonb)),'{passed}',coalesce((
  SELECT jsonb_agg(x.id ORDER BY x.n) FROM jsonb_array_elements_text(q.state->'passed') WITH ORDINALITY x(id,n)
  WHERE x.id=ANY(compatible) AND NOT x.id=ANY(changed)
 ),'[]'::jsonb)),'{position}',CASE WHEN EXISTS(
  SELECT 1 FROM jsonb_array_elements(p.body->'blocks') b WHERE b->>'id'=q.state->>'position' AND NOT coalesce((b->>'hiddenFromStudent')::boolean,false)
 ) THEN q.state->'position' ELSE 'null'::jsonb END),1
 FROM public.live_snapshot_progress q WHERE q.session_id=s.id AND q.snapshot_id=old.id;
 UPDATE public.live_sessions SET material_snapshot_id=next_id,material_plan_id=p.id,material_version_id=NULL,updated_at=now() WHERE id=s.id;
 RETURN next_id;
END;
$$;
-- Preserve the existing non-destructive endpoint for older Classroom builds.
CREATE OR REPLACE FUNCTION public.apply_active_lesson_revision(p_session_id uuid,p_expected_snapshot_id uuid,p_expected_revision integer)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT public.apply_active_lesson_revision(p_session_id,p_expected_snapshot_id,p_expected_revision,ARRAY[]::text[])
$$;
REVOKE ALL ON FUNCTION public.apply_active_lesson_revision(uuid,uuid,integer),public.apply_active_lesson_revision(uuid,uuid,integer,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_active_lesson_revision(uuid,uuid,integer),public.apply_active_lesson_revision(uuid,uuid,integer,text[]) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
