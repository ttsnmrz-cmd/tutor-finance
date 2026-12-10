-- #467 revision core, isolated candidate only. No API exposure or schema/data mutation
-- beyond installing these private functions. The transactional writer and retired
-- operation handling must be implemented and verified before enabling live edits.
BEGIN;
CREATE FUNCTION public.pp467_plan_revision(p_current jsonb,p_source jsonb,p_identity jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $$
DECLARE
 old_blocks jsonb:=p_current->'blocks'; new_blocks jsonb:=p_source->'blocks';
 old_stages jsonb:=p_current->'stages'; new_stages jsonb:=p_source->'stages';
 current_ids jsonb:='{}'; identity_map jsonb:='{}'; next_blocks jsonb:='[]';
 retired jsonb; prior jsonb; item jsonb; old_id text; source_id text; live_id text;
 unchanged boolean; pair record;
BEGIN
 IF jsonb_typeof(p_current) IS DISTINCT FROM 'object' OR jsonb_typeof(p_source) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_identity) IS DISTINCT FROM 'object'
 OR jsonb_typeof(old_blocks) IS DISTINCT FROM 'array' OR jsonb_typeof(new_blocks) IS DISTINCT FROM 'array'
 OR jsonb_typeof(old_stages) IS DISTINCT FROM 'array' OR jsonb_typeof(new_stages) IS DISTINCT FROM 'array'
 THEN RAISE EXCEPTION 'Invalid revision structure' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM (VALUES(old_blocks),(new_blocks),(old_stages),(new_stages)) a(items)
  WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(a.items) e
   WHERE jsonb_typeof(e->'id') IS DISTINCT FROM 'string' OR length(e->>'id') NOT BETWEEN 1 AND 160 OR position(':' in e->>'id')>0)
  OR (SELECT count(*) FROM jsonb_array_elements(a.items))<>(SELECT count(DISTINCT e->>'id') FROM jsonb_array_elements(a.items) e))
 THEN RAISE EXCEPTION 'Invalid or duplicate exercise or stage ID' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(new_blocks) b
   WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(new_stages) st WHERE st->>'id'=b->>'stage'))
 THEN RAISE EXCEPTION 'Exercise has no section' USING ERRCODE='22023'; END IF;
 -- Reverse the previous source->live map. Legacy snapshots start with identity.
 FOR pair IN SELECT key,value FROM jsonb_each(p_identity) LOOP
  IF jsonb_typeof(pair.value) IS DISTINCT FROM 'string' OR NOT EXISTS(
    SELECT 1 FROM jsonb_array_elements(old_blocks) b WHERE b->>'id'=pair.value#>>'{}')
    OR current_ids ? (pair.value#>>'{}')
  THEN RAISE EXCEPTION 'Invalid revision identity map' USING ERRCODE='22023'; END IF;
  current_ids:=jsonb_set(current_ids,ARRAY[pair.value#>>'{}'],to_jsonb(pair.key),true);
 END LOOP;
 FOR item IN SELECT value FROM jsonb_array_elements(old_blocks) LOOP
  old_id:=item->>'id';
  IF NOT current_ids ? old_id THEN current_ids:=jsonb_set(current_ids,ARRAY[old_id],to_jsonb(old_id),true); END IF;
 END LOOP;
 IF (SELECT count(*) FROM jsonb_each_text(current_ids))<>(SELECT count(DISTINCT value) FROM jsonb_each_text(current_ids))
 THEN RAISE EXCEPTION 'Ambiguous source identity' USING ERRCODE='22023'; END IF;
 -- New/edited blocks receive a fresh live-only ID. Source IDs never change.
 -- Pure placement/timing changes retain answers. Authoring/content changes
 -- intentionally invalidate the entire edited exercise, as approved by owner.
 FOR item IN SELECT value FROM jsonb_array_elements(new_blocks) LOOP
  source_id:=item->>'id'; prior:=NULL; old_id:=NULL;
  SELECT key INTO old_id FROM jsonb_each_text(current_ids) WHERE value=source_id;
  IF old_id IS NOT NULL THEN SELECT b INTO prior FROM jsonb_array_elements(old_blocks) b WHERE b->>'id'=old_id; END IF;
  unchanged:=prior IS NOT NULL AND
   (prior-'id'-'stage'-'minutes'-'joinPrevious')=(item-'id'-'stage'-'minutes'-'joinPrevious')
   AND coalesce((SELECT st->'homework' FROM jsonb_array_elements(old_stages) st WHERE st->>'id'=prior->>'stage'),'false'::jsonb)
     =coalesce((SELECT st->'homework' FROM jsonb_array_elements(new_stages) st WHERE st->>'id'=item->>'stage'),'false'::jsonb);
  live_id:=CASE WHEN unchanged THEN old_id ELSE gen_random_uuid()::text END;
  identity_map:=jsonb_set(identity_map,ARRAY[source_id],to_jsonb(live_id),true);
  next_blocks:=next_blocks||jsonb_build_array(jsonb_set(item,'{id}',to_jsonb(live_id),false));
 END LOOP;
 SELECT coalesce(jsonb_agg(b->>'id' ORDER BY ord),'[]'::jsonb) INTO retired
 FROM jsonb_array_elements(old_blocks) WITH ORDINALITY AS x(b,ord)
 WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(next_blocks) n WHERE n->>'id'=b->>'id');
 RETURN jsonb_build_object('body',jsonb_set(p_source,'{blocks}',next_blocks,false),'identity',identity_map,'retired',retired);
END;
$$;
REVOKE ALL ON FUNCTION public.pp467_plan_revision(jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.pp467_reconcile_progress(p_state jsonb,p_retired jsonb,p_next_ids jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE answers jsonb; passed jsonb; pos text; result jsonb:=p_state;
BEGIN
 IF jsonb_typeof(p_state->'answers') IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_state->'passed') IS DISTINCT FROM 'array'
 OR jsonb_typeof(p_retired) IS DISTINCT FROM 'array' OR jsonb_typeof(p_next_ids) IS DISTINCT FROM 'array'
 THEN RAISE EXCEPTION 'Invalid progress structure' USING ERRCODE='22023'; END IF;
 SELECT coalesce(jsonb_object_agg(key,value),'{}'::jsonb) INTO answers FROM jsonb_each(p_state->'answers')
 WHERE NOT p_retired ? split_part(key,':',1);
 SELECT coalesce(jsonb_agg(value ORDER BY ord),'[]'::jsonb) INTO passed
 FROM jsonb_array_elements(p_state->'passed') WITH ORDINALITY x(value,ord) WHERE NOT p_retired ? (value#>>'{}');
 result:=jsonb_set(jsonb_set(result,'{answers}',answers,false),'{passed}',passed,false);
 pos:=p_state->>'position';
 IF pos IS NOT NULL AND p_retired ? pos THEN
  -- Pick a valid current exercise if the former one was replaced/deleted.
  result:=jsonb_set(result,'{position}',coalesce(p_next_ids->0,'null'::jsonb),false);
 END IF;
 RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.pp467_reconcile_progress(jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
COMMIT;
