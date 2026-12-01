-- Draft: run on isolated Supabase first. No table writes; existing assignments and answers are untouched.
BEGIN;
CREATE FUNCTION public.check_secure_student_homework(p_access_token uuid,p_assignment_id uuid,p_block_id text,p_answers jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sid uuid:=public.notebook_token_student(p_access_token); b jsonb; result jsonb;
BEGIN
 IF p_answers IS NULL OR jsonb_typeof(p_answers)<>'object' OR octet_length(p_answers::text)>100000 OR p_block_id IS NULL OR length(p_block_id)>200 THEN
  RAISE EXCEPTION 'Invalid homework answers' USING ERRCODE='22023';
 END IF;
 SELECT x.block INTO b FROM public.homework_assignments h
 JOIN public.students s ON s.id=h.student_id AND s.teacher_id=h.teacher_id AND NOT s.archived
 CROSS JOIN LATERAL jsonb_array_elements(h.material_snapshot->'blocks') x(block)
 WHERE h.id=p_assignment_id AND h.student_id=sid AND h.status IN ('assigned','in_progress','returned')
 AND x.block->>'id'=p_block_id AND coalesce(x.block->>'hiddenFromStudent','false')<>'true';
 IF b IS NULL THEN RAISE EXCEPTION 'Homework unavailable' USING ERRCODE='42501'; END IF;
 IF b->>'type'='text' AND b->>'choiceMode'='columns' THEN
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(b->'items') i WHERE btrim(coalesce(i->>'prompt',''))<>'') OR EXISTS (
   SELECT 1 FROM jsonb_array_elements(b->'items') i WHERE btrim(coalesce(i->>'prompt',''))<>''
   AND (coalesce(i->>'columnWordId','')='' OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(b->'columns') c WHERE c->>'id'=i->>'expected'))
  ) THEN RAISE EXCEPTION 'Incomplete answer keys' USING ERRCODE='22023'; END IF;
  SELECT coalesce(jsonb_object_agg(i->>'columnWordId',CASE
    WHEN coalesce(p_answers->>(i->>'columnWordId'),'')='' THEN 'empty'
    WHEN p_answers->>(i->>'columnWordId')=i->>'expected' THEN 'correct' ELSE 'incorrect' END),'{}'::jsonb) INTO result
  FROM jsonb_array_elements(b->'items') i WHERE btrim(coalesce(i->>'prompt',''))<>'';
 ELSIF b->>'type'='true_false' THEN
  IF jsonb_array_length(b->'items')=0 OR EXISTS (SELECT 1 FROM jsonb_array_elements(b->'items') i WHERE coalesce(lower(btrim(i->>'expected')),'') NOT IN ('true','false')) THEN
   RAISE EXCEPTION 'Incomplete answer keys' USING ERRCODE='22023'; END IF;
  SELECT coalesce(jsonb_object_agg((ord-1)::text,CASE
    WHEN coalesce(p_answers->>((ord-1)::text),'')='' THEN 'empty'
    WHEN lower(p_answers->>((ord-1)::text))=lower(btrim(i->>'expected')) THEN 'correct' ELSE 'incorrect' END),'{}'::jsonb) INTO result
  FROM jsonb_array_elements(b->'items') WITH ORDINALITY AS x(i,ord);
 ELSE RAISE EXCEPTION 'Unsupported homework exercise' USING ERRCODE='22023'; END IF;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.check_secure_student_homework(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.check_secure_student_homework(uuid,uuid,text,jsonb) TO anon,authenticated;

-- Matching right-hand cards are visible exercise content, not private teacher notes.
-- Start with the existing authorized and filtered material response; restore ONLY
-- missing right-hand display text, from the same immutable assignment snapshot.
CREATE FUNCTION public.get_secure_student_homework_practice_material(p_access_token uuid,p_assignment_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sid uuid:=public.notebook_token_student(p_access_token); result jsonb; snapshot jsonb; blocks jsonb;
BEGIN
 result:=public.get_secure_student_homework_material(p_access_token=>p_access_token,p_assignment_id=>p_assignment_id);
 IF result IS NULL OR jsonb_typeof(result->'plan'->'blocks') IS DISTINCT FROM 'array' THEN RETURN result; END IF;
 SELECT h.material_snapshot INTO snapshot FROM public.homework_assignments h
 JOIN public.students s ON s.id=h.student_id AND s.teacher_id=h.teacher_id AND NOT s.archived
 WHERE h.id=p_assignment_id AND h.student_id=sid;
 IF snapshot IS NULL THEN RAISE EXCEPTION 'Homework unavailable' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(CASE WHEN b->>'type'='matching' AND jsonb_typeof(b->'items')='array'
 THEN jsonb_set(b,'{items}',coalesce((
  SELECT jsonb_agg(CASE WHEN (i->>'expected' IS NULL OR i->>'expected'='') AND original.item->>'expected' IS NOT NULL
   THEN i||jsonb_build_object('expected',original.item->'expected') ELSE i END ORDER BY io)
  FROM jsonb_array_elements(b->'items') WITH ORDINALITY AS y(i,io)
  LEFT JOIN LATERAL (
   SELECT oi.item FROM jsonb_array_elements(snapshot->'blocks') AS ob(block)
   CROSS JOIN LATERAL jsonb_array_elements(ob.block->'items') WITH ORDINALITY AS oi(item,ord)
   WHERE ob.block->>'id'=b->>'id' AND ob.block->>'type'='matching'
   AND coalesce(ob.block->>'hiddenFromStudent','false')<>'true' AND oi.ord=io
   AND oi.item->>'prompt'=i->>'prompt' LIMIT 1
  ) original ON true
 ),'[]'::jsonb)) ELSE b END ORDER BY bo),'[]'::jsonb) INTO blocks
 FROM jsonb_array_elements(result->'plan'->'blocks') WITH ORDINALITY AS x(b,bo);
 RETURN jsonb_set(result,'{plan,blocks}',blocks);
END; $$;
REVOKE ALL ON FUNCTION public.get_secure_student_homework_practice_material(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_secure_student_homework_practice_material(uuid,uuid) TO anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
