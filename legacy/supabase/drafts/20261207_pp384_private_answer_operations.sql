-- #384 server implementation slice. PRIVATE ONLY. No public activation.
-- Requires the existing snapshot progress schema. Never apply to production
-- before the versioned transport, material item validation and rollout gate.
BEGIN;

CREATE TABLE public.pp384_answer_versions (
 session_id uuid NOT NULL, snapshot_id uuid NOT NULL, student_id uuid NOT NULL,
 revision bigint NOT NULL CHECK(revision>=0),
 barrier bigint NOT NULL CHECK(barrier>=0 AND barrier<=revision),
 targets jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(targets)='object'),
 target_writers jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(target_writers)='object'),
 PRIMARY KEY(session_id,snapshot_id,student_id),
 FOREIGN KEY(session_id,snapshot_id,student_id)
  REFERENCES public.live_snapshot_progress(session_id,snapshot_id,student_id) ON DELETE CASCADE
);
CREATE TABLE public.pp384_answer_receipts (
 session_id uuid NOT NULL, snapshot_id uuid NOT NULL, student_id uuid NOT NULL,
 operation_id uuid NOT NULL, actor text NOT NULL CHECK(actor IN ('teacher','student')),
 operation jsonb NOT NULL CHECK(octet_length(operation::text)<=65536),
 outcome text NOT NULL CHECK(outcome IN ('accepted','superseded')),
 revision bigint NOT NULL CHECK(revision>=0),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(session_id,snapshot_id,student_id,operation_id),
 FOREIGN KEY(session_id,snapshot_id,student_id)
  REFERENCES public.live_snapshot_progress(session_id,snapshot_id,student_id) ON DELETE CASCADE
);
ALTER TABLE public.pp384_answer_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pp384_answer_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pp384_answer_versions,public.pp384_answer_receipts FROM PUBLIC,anon,authenticated;

-- Internal pure reducer. The caller must validate intent against the material
-- and classify freshness. The replay flag is NOT an API parameter for clients.
CREATE FUNCTION public.pp384_reduce_answer_op(
 p_state jsonb,p_targets jsonb,p_revision bigint,p_barrier bigint,p_op jsonb,p_replay boolean
) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE
 b text:=p_op->>'block'; f text:=p_op->>'field'; k text;
 kind text:=p_op->>'kind'; item text:=p_op->>'item'; exclusive text:=p_op->>'exclusive';
 base bigint; answers jsonb:=p_state->'answers'; m jsonb; val jsonb:=p_op->'value';
 original_state jsonb:=p_state;
 old_destination jsonb; destination jsonb; d jsonb; entry record;
 block_target text; reset_target text; t text; seq jsonb; before_item jsonb;
 reordered jsonb:='[]'; elem jsonb; inserted boolean:=false;
 touch text[]; conflict text[];
 tile_id jsonb; slot_index integer; tile_count integer; from_index integer; old_slot jsonb;
BEGIN
 IF p_op IS NULL OR jsonb_typeof(p_op) IS DISTINCT FROM 'object'
 OR octet_length(p_op::text)>65536 OR p_replay IS NULL
 OR p_revision IS NULL OR p_revision<0 OR p_barrier IS NULL OR p_barrier<0 OR p_barrier>p_revision
 OR jsonb_typeof(answers) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_targets) IS DISTINCT FROM 'object'
 OR b IS NULL OR length(b) NOT BETWEEN 1 AND 160 OR position(':' in b)>0
 OR kind IS NULL OR kind NOT IN ('set','remove','place','scalar','move','tile','reset','navigate','pass')
 OR jsonb_typeof(p_op->'base') IS DISTINCT FROM 'number'
 OR (p_op->>'base') !~ '^[0-9]{1,16}$'
 THEN RAISE EXCEPTION 'Invalid answer operation' USING ERRCODE='22023'; END IF;
 base:=(p_op->>'base')::bigint;
 IF base>p_revision THEN RAISE EXCEPTION 'Future answer revision' USING ERRCODE='22023'; END IF;
 block_target:=jsonb_build_array(b,'block')::text;
 reset_target:=jsonb_build_array(b,'reset')::text;
 touch:=ARRAY[block_target]; conflict:=ARRAY[reset_target];
 IF kind IN ('navigate','pass') THEN
  t:=CASE WHEN kind='navigate' THEN jsonb_build_array('navigation','position')::text ELSE jsonb_build_array('navigation','passed',b)::text END;
  touch:=ARRAY[t];conflict:=ARRAY[t];
  IF kind='navigate' THEN p_state:=jsonb_set(p_state,'{position}',to_jsonb(b),false);
  ELSE
   IF jsonb_typeof(p_state->'passed') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid navigation' USING ERRCODE='22023'; END IF;
   IF NOT (p_state->'passed' @> jsonb_build_array(b)) THEN p_state:=jsonb_set(p_state,'{passed}',(p_state->'passed')||jsonb_build_array(b),false); END IF;
  END IF;
 ELSIF kind='reset' THEN
  touch:=array_append(touch,reset_target); conflict:=array_append(conflict,block_target);
  SELECT coalesce(jsonb_object_agg(e.key,e.value),'{}'::jsonb) INTO answers
  FROM jsonb_each(answers) e WHERE left(e.key,length(b)+1)<>b||':';
  answers:=jsonb_set(answers,ARRAY[b||':reset-epoch'],to_jsonb((p_revision+1)::text),true);
 ELSE
  IF f IS NULL OR length(f) NOT BETWEEN 1 AND 16000
  OR f IN ('checked','imageGapChecked','reset-epoch','selected','match-order')
  THEN RAISE EXCEPTION 'Invalid answer field' USING ERRCODE='22023'; END IF;
  k:=b||':'||f;
  IF kind IN ('set','remove','place') THEN
   IF item IS NULL OR length(item) NOT BETWEEN 1 AND 160
   OR (kind<>'remove' AND NOT (p_op ? 'value'))
   OR (kind='place' AND coalesce(exclusive,'') NOT IN ('zone','value'))
   OR (kind='set' AND exclusive IS NOT NULL)
   OR (exclusive IS NOT NULL AND exclusive NOT IN ('zone','value'))
   THEN RAISE EXCEPTION 'Invalid map operation' USING ERRCODE='22023'; END IF;
   m:=coalesce(answers->k,'{}'::jsonb);
   IF jsonb_typeof(m) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Answer map expected' USING ERRCODE='22023'; END IF;
   t:=jsonb_build_array(b,f,'item',item)::text;
   touch:=array_append(touch,t); conflict:=array_append(conflict,t);
   old_destination:=CASE exclusive WHEN 'zone' THEN m->item->'zone' WHEN 'value' THEN m->item END;
   IF old_destination IS NOT NULL AND old_destination<>'null'::jsonb THEN
    t:=jsonb_build_array(b,f,'destination',old_destination)::text;
    touch:=array_append(touch,t); conflict:=array_append(conflict,t);
   END IF;
   IF kind='place' THEN
    IF exclusive='zone' AND (jsonb_typeof(val) IS DISTINCT FROM 'object' OR NOT (val ? 'zone')
      OR jsonb_typeof(val->'zone') NOT IN ('null','string'))
    THEN RAISE EXCEPTION 'Invalid zone' USING ERRCODE='22023'; END IF;
    IF exclusive='value' AND jsonb_typeof(val) NOT IN ('number','string')
    THEN RAISE EXCEPTION 'Invalid destination' USING ERRCODE='22023'; END IF;
    destination:=CASE exclusive WHEN 'zone' THEN val->'zone' ELSE val END;
    IF destination IS NOT NULL AND destination<>'null'::jsonb THEN
     t:=jsonb_build_array(b,f,'destination',destination)::text;
     touch:=array_append(touch,t); conflict:=array_append(conflict,t);
     FOR entry IN SELECT * FROM jsonb_each(m) LOOP
      d:=CASE exclusive WHEN 'zone' THEN entry.value->'zone' ELSE entry.value END;
      IF entry.key<>item AND d=destination THEN
       t:=jsonb_build_array(b,f,'item',entry.key)::text;
       touch:=array_append(touch,t); conflict:=array_append(conflict,t);
       m:=m-entry.key;
      END IF;
     END LOOP;
    END IF;
   END IF;
   IF kind='remove' THEN m:=m-item; ELSE m:=jsonb_set(m,ARRAY[item],val,true); END IF;
   answers:=jsonb_set(answers,ARRAY[k],m,true);
   -- Match display order is derived from accepted pairs instead of stale client arrays.
   IF kind IN ('place','remove') AND exclusive='value' AND f='answers' THEN
    -- Only matching uses this field/placement combination; final adapter must enforce that.
    IF true THEN
     SELECT coalesce(jsonb_agg(x.value ORDER BY x.ord),'[]'::jsonb) INTO seq
     FROM jsonb_array_elements(coalesce(answers->(b||':match-order'),'[]'::jsonb)) WITH ORDINALITY x(value,ord)
     WHERE m ? (x.value#>>'{}') AND (x.value#>>'{}')<>item;
     IF kind='place' AND item ~ '^[0-9]{1,9}$' THEN seq:=seq||jsonb_build_array(item::integer); END IF;
     answers:=jsonb_set(answers,ARRAY[b||':match-order'],seq,true);
    END IF;
   END IF;
  ELSIF kind='tile' THEN
   -- One row is a coupled set of slots; distinct sentence rows remain independent.
   IF f<>'answers' OR item IS NULL OR length(item) NOT BETWEEN 1 AND 160
   OR jsonb_typeof(p_op->'tile') IS DISTINCT FROM 'string' OR length(p_op->>'tile') NOT BETWEEN 1 AND 160
   OR jsonb_typeof(p_op->'size') IS DISTINCT FROM 'number' OR (p_op->>'size') !~ '^[1-9][0-9]{0,3}$'
   OR jsonb_typeof(p_op->'slot') IS NULL OR jsonb_typeof(p_op->'slot') NOT IN ('null','number')
   THEN RAISE EXCEPTION 'Invalid tile move' USING ERRCODE='22023'; END IF;
   tile_count:=(p_op->>'size')::integer; tile_id:=p_op->'tile';
   IF tile_count>1000 THEN RAISE EXCEPTION 'Too many tile slots' USING ERRCODE='22023'; END IF;
   IF p_op->'slot'<>'null'::jsonb THEN
    IF (p_op->>'slot') !~ '^(0|[1-9][0-9]{0,3})$' THEN RAISE EXCEPTION 'Invalid tile slot' USING ERRCODE='22023'; END IF;
    slot_index:=(p_op->>'slot')::integer;
    IF slot_index>=tile_count THEN RAISE EXCEPTION 'Invalid tile slot' USING ERRCODE='22023'; END IF;
   END IF;
   t:=jsonb_build_array(b,f,'item',item)::text;
   touch:=array_append(touch,t); conflict:=array_append(conflict,t);
   m:=coalesce(answers->k,'{}'::jsonb);
   IF jsonb_typeof(m) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Answer map expected' USING ERRCODE='22023'; END IF;
   seq:=m->item;
   IF seq IS NULL THEN SELECT jsonb_agg('null'::jsonb) INTO seq FROM generate_series(1,tile_count); END IF;
   IF jsonb_typeof(seq) IS DISTINCT FROM 'array' OR jsonb_array_length(seq)<>tile_count
   OR EXISTS(SELECT 1 FROM jsonb_array_elements(seq) x WHERE jsonb_typeof(x.value) NOT IN ('null','string'))
   OR (SELECT count(*) FROM jsonb_array_elements(seq) x WHERE x.value<>'null'::jsonb)<>
      (SELECT count(DISTINCT x.value) FROM jsonb_array_elements(seq) x WHERE x.value<>'null'::jsonb)
   THEN RAISE EXCEPTION 'Invalid existing tile row' USING ERRCODE='22023'; END IF;
   SELECT (x.ord-1)::integer INTO from_index FROM jsonb_array_elements(seq) WITH ORDINALITY x(value,ord) WHERE x.value=tile_id;
   IF slot_index IS NULL THEN
    IF from_index IS NOT NULL THEN seq:=jsonb_set(seq,ARRAY[from_index::text],'null'::jsonb,false); END IF;
   ELSE
    old_slot:=seq->slot_index;
    IF from_index IS NOT NULL THEN seq:=jsonb_set(seq,ARRAY[from_index::text],old_slot,false); END IF;
    seq:=jsonb_set(seq,ARRAY[slot_index::text],tile_id,false);
   END IF;
   answers:=jsonb_set(answers,ARRAY[k],jsonb_set(m,ARRAY[item],seq,true),true);
  ELSIF kind='move' THEN
   t:=jsonb_build_array(b,f,'sequence')::text;
   touch:=array_append(touch,t); conflict:=array_append(conflict,t);
   seq:=coalesce(answers->k,p_op->'initial');
   val:=p_op->'item'; before_item:=p_op->'before';
   IF jsonb_typeof(seq) IS DISTINCT FROM 'array' OR val IS NULL OR before_item IS NULL
   OR val='null'::jsonb OR val=before_item
   OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(seq) x WHERE x.value=val)
   OR (before_item<>'null'::jsonb AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(seq) x WHERE x.value=before_item))
   OR (SELECT count(*) FROM jsonb_array_elements(seq))<>(SELECT count(DISTINCT x.value) FROM jsonb_array_elements(seq) x)
   THEN RAISE EXCEPTION 'Invalid sequence move' USING ERRCODE='22023'; END IF;
   FOR elem IN SELECT x.value FROM jsonb_array_elements(seq) x LOOP
    IF elem=val THEN CONTINUE; END IF;
    IF elem=before_item THEN reordered:=reordered||jsonb_build_array(val); inserted:=true; END IF;
    reordered:=reordered||jsonb_build_array(elem);
   END LOOP;
   IF NOT inserted THEN reordered:=reordered||jsonb_build_array(val); END IF;
   answers:=jsonb_set(answers,ARRAY[k],reordered,true);
  ELSE
   IF NOT (p_op ? 'value') THEN RAISE EXCEPTION 'Missing scalar value' USING ERRCODE='22023'; END IF;
   t:=jsonb_build_array(b,f,'scalar')::text;
   touch:=array_append(touch,t); conflict:=array_append(conflict,t);
   answers:=jsonb_set(answers,ARRAY[k],val,true);
  END IF;
 END IF;
 IF p_replay AND (base<p_barrier OR EXISTS(
  SELECT 1 FROM unnest(conflict) x(target) WHERE coalesce((p_targets->>x.target)::bigint,0)>base
 )) THEN
  RETURN jsonb_build_object('status','superseded','state',original_state,'targets',p_targets,'revision',p_revision);
 END IF;
 IF kind NOT IN ('navigate','pass') THEN answers:=answers-(b||':checked')-(b||':imageGapChecked'); END IF;
 p_state:=jsonb_set(p_state,'{answers}',answers,false);
 IF octet_length(p_state::text)>2000000 THEN RAISE EXCEPTION 'Progress exceeds limit' USING ERRCODE='22023'; END IF;
 FOREACH t IN ARRAY touch LOOP p_targets:=jsonb_set(p_targets,ARRAY[t],to_jsonb(p_revision+1),true); END LOOP;
 RETURN jsonb_build_object('status','accepted','state',p_state,'targets',p_targets,'revision',p_revision+1);
END;
$$;
REVOKE ALL ON FUNCTION public.pp384_reduce_answer_op(jsonb,jsonb,bigint,bigint,jsonb,boolean) FROM PUBLIC,anon,authenticated;

-- Read appended material if the existing append migration is installed.
CREATE FUNCTION public.pp384_effective_material(p_snapshot_id uuid,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $pp384$
DECLARE result jsonb;
BEGIN
 IF to_regprocedure('public.pp_live_effective_material(uuid,jsonb)') IS NULL THEN RETURN p_body; END IF;
 EXECUTE 'SELECT public.pp_live_effective_material($1,$2)' INTO result USING p_snapshot_id,p_body;
 RETURN result;
END;
$pp384$;
REVOKE ALL ON FUNCTION public.pp384_effective_material(uuid,jsonb) FROM PUBLIC,anon,authenticated;

-- Private transaction boundary, not a PostgREST RPC exposed to either role.
-- Reuses the existing active-snapshot, participant, teacher and token checks.
-- Existing full-state writers are detected with a replay barrier; activation
-- must disable their answer writes before this transport is exposed.
CREATE FUNCTION public.pp384_apply_answer_op_internal(
 p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_access_token uuid,
 p_operation_id uuid,p_op jsonb,p_replay boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
 progress public.live_snapshot_progress%ROWTYPE;
 meta public.pp384_answer_versions%ROWTYPE;
 receipt public.pp384_answer_receipts%ROWTYPE;
 actor_role text:=CASE WHEN p_access_token IS NULL THEN 'teacher' ELSE 'student' END;
 result jsonb; outcome text; next_revision bigint;
 effective_targets jsonb; actual_targets jsonb; entry record;
 writer text:=p_op->>'writer'; sequence bigint;
BEGIN
 PERFORM 1 FROM public.live_sessions WHERE id=p_session_id FOR SHARE;
 IF NOT public.access_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token,true)
 THEN RAISE EXCEPTION 'Progress unavailable' USING ERRCODE='42501'; END IF;
 IF p_op->>'kind' IN ('navigate','pass') AND p_access_token IS NULL THEN RAISE EXCEPTION 'Student navigation only' USING ERRCODE='42501'; END IF;
 IF p_operation_id IS NULL OR p_op IS NULL OR p_replay IS NULL
 OR octet_length(p_op::text)>65536
 THEN RAISE EXCEPTION 'Invalid answer operation' USING ERRCODE='22023'; END IF;
 -- Original material check is preserved for the private core. A separately
 -- installed protocol adapter supplies effective-material validation.
 IF NOT EXISTS(SELECT 1 FROM public.live_material_snapshots m
 CROSS JOIN LATERAL jsonb_array_elements(public.pp384_effective_material(m.id,m.body)->'blocks') b(value)
 WHERE m.id=p_snapshot_id AND m.session_id=p_session_id
 AND b.value->>'id'=p_op->>'block' AND coalesce(b.value->>'hiddenFromStudent','false')<>'true'
 AND coalesce(b.value->>'scope','lesson')<>'homework')
 THEN RAISE EXCEPTION 'Answer target unavailable' USING ERRCODE='22023'; END IF;
 INSERT INTO public.live_snapshot_progress(session_id,snapshot_id,student_id,state)
 VALUES(p_session_id,p_snapshot_id,p_student_id,coalesce(public.previous_snapshot_state(p_session_id,p_snapshot_id,p_student_id),
 '{"answers":{},"position":null,"passed":[]}'::jsonb)) ON CONFLICT DO NOTHING;
 SELECT * INTO STRICT progress FROM public.live_snapshot_progress
 WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id FOR UPDATE;
 SELECT * INTO receipt FROM public.pp384_answer_receipts
 WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id AND operation_id=p_operation_id;
 IF FOUND THEN
  IF receipt.actor<>actor_role OR receipt.operation<>p_op THEN
   RAISE EXCEPTION 'Operation ID already used' USING ERRCODE='22023';
  END IF;
  RETURN jsonb_build_object('status',receipt.outcome,'duplicate',true,'state',progress.state,
    'revision',progress.revision,'operationRevision',receipt.revision);
 END IF;
 INSERT INTO public.pp384_answer_versions(session_id,snapshot_id,student_id,revision,barrier)
 VALUES(p_session_id,p_snapshot_id,p_student_id,progress.revision,progress.revision) ON CONFLICT DO NOTHING;
 SELECT * INTO STRICT meta FROM public.pp384_answer_versions
 WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id FOR UPDATE;
 IF meta.revision<>progress.revision THEN
  -- A legacy writer changed the state without target metadata.
  meta.barrier:=progress.revision; meta.targets:='{}'::jsonb; meta.target_writers:='{}'::jsonb;
 END IF;
 effective_targets:=meta.targets; actual_targets:=meta.targets;
 -- A validated predecessor chain may replay its own earlier accepted edits,
 -- but never a target last written by a different writer. The wrapper validates
 -- sequence, writer binding and predecessor receipt before invoking this core.
 IF writer IS NOT NULL AND p_replay THEN
  sequence:=(p_op->>'sequence')::bigint;
  FOR entry IN SELECT * FROM jsonb_each(meta.target_writers) LOOP
   IF entry.key<>jsonb_build_array(p_op->>'block','block')::text
   AND entry.value->>'writer'=writer AND entry.value->>'actor'=actor_role
   AND (entry.value->>'sequence')::bigint<sequence THEN
    effective_targets:=jsonb_set(effective_targets,ARRAY[entry.key],to_jsonb(0),true);
   END IF;
  END LOOP;
 END IF;
 result:=public.pp384_reduce_answer_op(progress.state,effective_targets,progress.revision,meta.barrier,p_op,p_replay);
 outcome:=result->>'status'; next_revision:=(result->>'revision')::bigint;
 IF outcome='accepted' THEN
  FOR entry IN SELECT * FROM jsonb_each(result->'targets') LOOP
   IF (entry.value#>>'{}')::bigint=next_revision THEN
    actual_targets:=jsonb_set(actual_targets,ARRAY[entry.key],entry.value,true);
    IF writer IS NOT NULL THEN
     meta.target_writers:=jsonb_set(meta.target_writers,ARRAY[entry.key],jsonb_build_object('writer',writer,'actor',actor_role,'sequence',(p_op->>'sequence')::bigint),true);
    ELSE meta.target_writers:=meta.target_writers-entry.key; END IF;
   END IF;
  END LOOP;
  UPDATE public.live_snapshot_progress SET state=result->'state',revision=next_revision,updated_at=now()
  WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id;
 END IF;
 UPDATE public.pp384_answer_versions SET revision=next_revision,barrier=meta.barrier,targets=actual_targets,target_writers=meta.target_writers
 WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id;
 INSERT INTO public.pp384_answer_receipts(session_id,snapshot_id,student_id,operation_id,actor,operation,outcome,revision)
 VALUES(p_session_id,p_snapshot_id,p_student_id,p_operation_id,actor_role,p_op,outcome,next_revision);
 RETURN jsonb_build_object('status',outcome,'duplicate',false,'state',result->'state','revision',next_revision,'operationRevision',next_revision);
END;
$$;
REVOKE ALL ON FUNCTION public.pp384_apply_answer_op_internal(uuid,uuid,uuid,uuid,uuid,jsonb,boolean) FROM PUBLIC,anon,authenticated;
COMMIT;
