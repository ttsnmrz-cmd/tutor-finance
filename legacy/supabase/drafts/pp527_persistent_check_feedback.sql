-- Candidate only. Install after #384 shared presentation; preserve current
-- reducer and publisher definitions (including parallel compatible changes).
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE FUNCTION public.pp527_retain_check_feedback(p_before jsonb,p_after jsonb,p_block text,p_field text,p_touched text)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE
 meta jsonb:=p_before->(p_block||':check-feedback');
 old_value jsonb; new_value jsonb; dirty jsonb; item text;
BEGIN
 IF p_field IS NULL OR p_field NOT IN ('answers','placements','order','imageGapAnswers','imageGapPlaced') THEN RETURN p_after; END IF;
 IF jsonb_typeof(meta) IS DISTINCT FROM 'object' OR meta->>'version' IS DISTINCT FROM '1'
 OR jsonb_typeof(meta->'dirty') IS DISTINCT FROM 'object' THEN
  IF p_before->(p_block||':checked') IS DISTINCT FROM 'true'::jsonb
  AND p_before->(p_block||':imageGapChecked') IS DISTINCT FROM 'true'::jsonb THEN RETURN p_after; END IF;
  meta:='{"version":1,"dirty":{}}'::jsonb;
 END IF;
 old_value:=p_before->(p_block||':'||p_field);
 new_value:=p_after->(p_block||':'||p_field);
 dirty:=meta->'dirty'->p_field;
 IF jsonb_typeof(dirty) IS DISTINCT FROM 'object' THEN dirty:='{}'::jsonb; END IF;
 IF p_field='order' THEN
  IF old_value IS DISTINCT FROM new_value THEN dirty:=jsonb_set(dirty,ARRAY['$sequence'],'true'::jsonb,true); END IF;
 ELSE
  IF jsonb_typeof(old_value) IS DISTINCT FROM 'object' THEN old_value:='{}'::jsonb; END IF;
  IF jsonb_typeof(new_value) IS DISTINCT FROM 'object' THEN new_value:='{}'::jsonb; END IF;
  FOR item IN SELECT k FROM (SELECT jsonb_object_keys(old_value) AS k UNION SELECT jsonb_object_keys(new_value) AS k) keys
  WHERE old_value->k IS DISTINCT FROM new_value->k LOOP
   dirty:=jsonb_set(dirty,ARRAY[item],'true'::jsonb,true);
  END LOOP;
 END IF;
 IF p_touched IS NOT NULL THEN dirty:=jsonb_set(dirty,ARRAY[p_touched],'true'::jsonb,true); END IF;
 meta:=jsonb_set(meta,ARRAY['dirty',p_field],dirty,true);
 RETURN jsonb_set(p_after,ARRAY[p_block||':check-feedback'],meta,true);
END;
$$;
REVOKE ALL ON FUNCTION public.pp527_retain_check_feedback(jsonb,jsonb,text,text,text) FROM PUBLIC,anon,authenticated;
DO $patch$
DECLARE target regprocedure; original text; anchor text; replacement text;
BEGIN
 target:='public.pp384_reduce_answer_op(jsonb,jsonb,bigint,bigint,jsonb,boolean)'::regprocedure;
 original:=pg_get_functiondef(target);
 anchor:=$a$ IF kind NOT IN ('navigate','pass') THEN answers:=answers-(b||':checked')-(b||':imageGapChecked'); END IF;$a$;
 replacement:=$a$ IF kind NOT IN ('navigate','pass','reset') THEN answers:=public.pp527_retain_check_feedback(original_state->'answers',answers,b,f,CASE WHEN kind='set' THEN item END); END IF;
 IF kind NOT IN ('navigate','pass') THEN answers:=answers-(b||':checked')-(b||':imageGapChecked'); END IF;$a$;
 IF length(original)-length(replace(original,anchor,''))<>length(anchor) THEN RAISE EXCEPTION 'Check feedback: reducer source drift'; END IF;
 EXECUTE replace(original,anchor,replacement);
 target:='public.pp384_publish_presentation(uuid,uuid,uuid,uuid,uuid,bigint,uuid,text,text,text,jsonb)'::regprocedure;
 original:=pg_get_functiondef(target);
 anchor:=$a$answers:=jsonb_set(answers,ARRAY[p_block||':imageGapChecked'],'true'::jsonb,true);$a$;
 replacement:=anchor||$a$
  answers:=jsonb_set(answers,ARRAY[p_block||':check-feedback'],'{"version":1,"dirty":{}}'::jsonb,true);$a$;
 IF length(original)-length(replace(original,anchor,''))<>length(anchor) THEN RAISE EXCEPTION 'Check feedback: publisher source drift'; END IF;
 EXECUTE replace(original,anchor,replacement);
END;
$patch$;
COMMIT;
