-- #518 phase B / private server candidate. DO NOT install in production or grant
-- EXECUTE on the reveal operation. Run on a synthetic, isolated database first.
-- The caller must wrap installation in a transaction. No client RPC is enabled.
DO $guard$
DECLARE effective text; writer text;
BEGIN
 effective:=pg_get_functiondef('public.pp467_effective_material(uuid,jsonb)'::regprocedure);
 writer:=pg_get_functiondef('public.save_snapshot_progress(uuid,uuid,uuid,bigint,jsonb,uuid)'::regprocedure);
 IF strpos(effective,'FROM public.pp467_live_revisions')=0
 OR strpos(effective,'public.pp_live_effective_material')=0
 OR strpos(effective,'pp518_')>0
 OR strpos(writer,'IF EXISTS(SELECT 1 FROM public.pp467_live_revisions WHERE snapshot_id=p_snapshot_id) THEN')=0
 OR strpos(writer,'pp518_')>0
 THEN RAISE EXCEPTION 'PP518 incompatible installed revision/progress contract'; END IF;
END $guard$;

CREATE TABLE public.pp518_revealed_reserves(
 snapshot_id uuid NOT NULL REFERENCES public.live_material_snapshots(id) ON DELETE CASCADE,
 block_id text NOT NULL CHECK(length(block_id) BETWEEN 1 AND 160 AND position(':' in block_id)=0),
 revealed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(snapshot_id,block_id)
);
ALTER TABLE public.pp518_revealed_reserves ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pp518_revealed_reserves FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.pp518_is_reserve(p_body jsonb,p_block jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$
 SELECT coalesce(p_block->>'scope'='reserve'
  AND p_block->'hiddenFromStudent'='true'::jsonb
  AND p_block->'reserveForLesson'='true'::jsonb
  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(p_body->'stages','[]'::jsonb)) st
    WHERE st->>'id'=p_block->>'stage' AND st->'homework'='true'::jsonb),false)
$f$;

CREATE FUNCTION public.pp518_minutes(p_value jsonb)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$
 SELECT CASE WHEN jsonb_typeof(p_value)='number' THEN greatest(0,(p_value#>>'{}')::numeric) ELSE 0 END
$f$;

-- Recompute from the immutable/revised raw body, not the previously projected
-- result. Repeated reads and retries never add minutes twice. The ID is the
-- live identity, not the source ID: an edited/replaced reserve is pending again.
CREATE FUNCTION public.pp518_project_reserves(p_snapshot_id uuid,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO '' AS $f$
DECLARE ids text[]; extra numeric; new_blocks jsonb; new_stages jsonb;
BEGIN
 IF p_body IS NULL OR NOT EXISTS(SELECT 1 FROM public.pp518_revealed_reserves r WHERE r.snapshot_id=p_snapshot_id) THEN RETURN p_body; END IF;
 SELECT array_agg(b->>'id'),sum(public.pp518_minutes(b->'minutes')) INTO ids,extra
 FROM jsonb_array_elements(p_body->'blocks') b
 JOIN public.pp518_revealed_reserves r ON r.snapshot_id=p_snapshot_id AND r.block_id=b->>'id'
 WHERE public.pp518_is_reserve(p_body,b);
 IF ids IS NULL THEN RETURN p_body; END IF;
 -- A receipt identifies exactly one block. Never unhide a sibling with the same ID.
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_body->'blocks') b
   WHERE b->>'id'=ANY(ids) GROUP BY b->>'id' HAVING count(*)>1)
 THEN RAISE EXCEPTION 'Ambiguous reserve ID' USING ERRCODE='22023'; END IF;
 SELECT jsonb_agg(CASE WHEN b->>'id'=ANY(ids)
  THEN b||'{"scope":"lesson","hiddenFromStudent":false,"reserveForLesson":false,"reserveRevealedForLesson":true,"joinPrevious":false}'::jsonb
  ELSE b END ORDER BY ord) INTO new_blocks
 FROM jsonb_array_elements(p_body->'blocks') WITH ORDINALITY AS x(b,ord);
 SELECT coalesce(jsonb_agg(CASE WHEN delta.minutes IS NULL THEN st ELSE
  jsonb_set(st,'{minutes}',to_jsonb(delta.minutes+CASE WHEN EXISTS(
    SELECT 1 FROM jsonb_array_elements(p_body->'blocks') b
    WHERE b->>'stage'=st->>'id' AND b->>'scope'='lesson' AND coalesce(b->>'hiddenFromStudent','false')<>'true'
  ) THEN public.pp518_minutes(st->'minutes') ELSE 0 END),true) END ORDER BY ord),'[]'::jsonb)
 INTO new_stages FROM jsonb_array_elements(p_body->'stages') WITH ORDINALITY AS x(st,ord)
 LEFT JOIN LATERAL (
  SELECT sum(public.pp518_minutes(b->'minutes')) AS minutes FROM jsonb_array_elements(p_body->'blocks') b
  WHERE b->>'stage'=st->>'id' AND b->>'id'=ANY(ids)
 ) delta ON true;
 RETURN p_body||jsonb_build_object('blocks',new_blocks,'stages',new_stages,
   'duration',public.pp518_minutes(p_body->'duration')+extra);
END $f$;

-- #467 revision writer still compares/commits its raw effective body. Its
-- identity map, receipts, and generation remain independent of reveal.
-- All installed teacher/student/PP384 readers already call this function.
CREATE OR REPLACE FUNCTION public.pp467_effective_material(p_snapshot_id uuid,p_original jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO '' AS $f$
DECLARE result jsonb;
BEGIN
 SELECT effective_body INTO result FROM public.pp467_live_revisions
 WHERE snapshot_id=p_snapshot_id ORDER BY generation DESC LIMIT 1;
 IF NOT FOUND THEN
  IF to_regprocedure('public.pp_live_effective_material(uuid,jsonb)') IS NULL THEN result:=p_original;
  ELSE EXECUTE 'SELECT public.pp_live_effective_material($1,$2)' INTO result USING p_snapshot_id,p_original; END IF;
 END IF;
 RETURN public.pp518_project_reserves(p_snapshot_id,result);
END $f$;

CREATE FUNCTION public.pp518_state_mentions(p_state jsonb,p_block_id text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$
 SELECT coalesce(p_state->>'position'=p_block_id,false)
 OR coalesce(p_state->'passed' ? p_block_id,false)
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(coalesce(p_state->'answers','{}'::jsonb)) k
    WHERE k=p_block_id OR split_part(k,':',1)=p_block_id)
$f$;

-- Legacy whole-state writer previously did not validate every target. Preserve
-- its authorization, revision and #467 retired-ID reconciliation exactly.
CREATE FUNCTION public.pp518_reject_pending_progress(p_snapshot_id uuid,p_state jsonb)
RETURNS void LANGUAGE plpgsql STABLE SET search_path TO '' AS $f$
BEGIN
 IF EXISTS(SELECT 1 FROM public.live_material_snapshots m
  CROSS JOIN LATERAL (SELECT public.pp467_effective_material(m.id,m.body) AS body) e
  CROSS JOIN LATERAL jsonb_array_elements(e.body->'blocks') b
  WHERE m.id=p_snapshot_id AND public.pp518_is_reserve(e.body,b)
  AND public.pp518_state_mentions(p_state,b->>'id'))
 THEN RAISE EXCEPTION 'Reserve target unavailable' USING ERRCODE='22023'; END IF;
END $f$;
DO $patch$
DECLARE src text; anchor constant text:='IF EXISTS(SELECT 1 FROM public.pp467_live_revisions WHERE snapshot_id=p_snapshot_id) THEN';
BEGIN
 src:=pg_get_functiondef('public.save_snapshot_progress(uuid,uuid,uuid,bigint,jsonb,uuid)'::regprocedure);
 IF (length(src)-length(replace(src,anchor,'')))/length(anchor)<>1 THEN RAISE EXCEPTION 'PP518 legacy writer anchor drift'; END IF;
 EXECUTE replace(src,anchor,'PERFORM public.pp518_reject_pending_progress(p_snapshot_id,p_state);'||chr(10)||' '||anchor);
END $patch$;

-- The installed #467 writer compares raw revisions, which is correct. Its
-- fallback list for a replaced/deleted current exercise must, however, include
-- previously revealed reserves. Also project the old body in the retired-ID
-- lookup so late #384 operations for an edited revealed block are superseded.
DO $revision_compat$
DECLARE item record; src text;
BEGIN
 FOR item IN SELECT * FROM (VALUES
 ('public.pp467_save_revision_private(uuid,uuid,integer,integer,jsonb,uuid)',
  $a$FROM jsonb_array_elements(planned->'body'->'blocks') WITH ORDINALITY AS x(b,ord)$a$,
  $a$FROM jsonb_array_elements(public.pp518_project_reserves(m.id,planned->'body')->'blocks') WITH ORDINALITY AS x(b,ord)$a$),
 ('public.pp467_retired_block(uuid,text)',
  $a$FROM jsonb_array_elements(base_body->'blocks') b$a$,
  $a$FROM jsonb_array_elements(public.pp518_project_reserves(p_snapshot_id,base_body)->'blocks') b$a$)
 ) a(signature,anchor,replacement) LOOP
  src:=pg_get_functiondef(item.signature::regprocedure);
  IF (length(src)-length(replace(src,item.anchor,'')))/length(item.anchor)<>1
   OR strpos(src,'pp518_')>0 THEN RAISE EXCEPTION 'PP518 incompatible revision reader: %',item.signature; END IF;
  EXECUTE replace(src,item.anchor,item.replacement);
 END LOOP;
END $revision_compat$;

-- Private candidate: owner-authenticated current snapshot only. Session row
-- lock serializes reveal with Finish, revision writer and answer writes.
-- No source write, no progress reset, no extra polling, no public grant.
CREATE FUNCTION public.pp518_reveal_private(p_session_id uuid,p_snapshot_id uuid,p_block_id text)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO '' AS $f$
DECLARE s public.live_sessions%ROWTYPE; m public.live_material_snapshots%ROWTYPE;
 body jsonb; target jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.platform_teacher_access_mode() IS DISTINCT FROM 'active'
 THEN RAISE EXCEPTION 'Teacher account unavailable' USING ERRCODE='42501'; END IF;
 IF p_block_id IS NULL OR length(p_block_id) NOT BETWEEN 1 AND 160 OR position(':' in p_block_id)>0
 THEN RAISE EXCEPTION 'Invalid reserve ID' USING ERRCODE='22023'; END IF;
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active lesson unavailable' USING ERRCODE='42501'; END IF;
 IF s.material_snapshot_id IS DISTINCT FROM p_snapshot_id THEN RAISE EXCEPTION 'Material changed' USING ERRCODE='PT409'; END IF;
 SELECT * INTO STRICT m FROM public.live_material_snapshots WHERE id=p_snapshot_id AND session_id=s.id AND teacher_id=s.teacher_id;
 body:=public.pp467_effective_material(m.id,m.body);
 BEGIN
  SELECT b INTO STRICT target FROM jsonb_array_elements(body->'blocks') b WHERE b->>'id'=p_block_id;
 EXCEPTION WHEN no_data_found OR too_many_rows THEN
  RAISE EXCEPTION 'Reserve target unavailable' USING ERRCODE='22023';
 END;
 IF EXISTS(SELECT 1 FROM public.pp518_revealed_reserves WHERE snapshot_id=m.id AND block_id=p_block_id)
  AND target->'reserveRevealedForLesson'='true'::jsonb
 THEN RETURN jsonb_build_object('duplicate',true,'snapshotId',m.id,'body',body); END IF;
 IF NOT public.pp518_is_reserve(body,target) THEN RAISE EXCEPTION 'Reserve target unavailable' USING ERRCODE='22023'; END IF;
 -- Capture already-inherited state before the visible body changes. A
 -- participant without existing progress must not lose unrelated answers.
 INSERT INTO public.live_snapshot_progress(session_id,snapshot_id,student_id,state)
 SELECT s.id,m.id,lp.student_id,coalesce(prior.state,'{"answers":{},"position":null,"passed":[]}'::jsonb) FROM public.live_session_participants lp
 CROSS JOIN LATERAL (SELECT public.previous_snapshot_state(s.id,m.id,lp.student_id) AS state) prior
 WHERE lp.session_id=s.id ON CONFLICT DO NOTHING;
 -- Fail closed on pre-existing impossible/forged answers for a pending
 -- reserve rather than expose them on reveal or silently erase progress.
 IF EXISTS(SELECT 1 FROM public.live_snapshot_progress p WHERE p.session_id=s.id AND p.snapshot_id=m.id
   AND public.pp518_state_mentions(p.state,p_block_id))
 THEN RAISE EXCEPTION 'Pending reserve already has progress; review required' USING ERRCODE='PT409'; END IF;
 INSERT INTO public.pp518_revealed_reserves(snapshot_id,block_id) VALUES(m.id,p_block_id);
 RETURN jsonb_build_object('duplicate',false,'snapshotId',m.id,'body',public.pp467_effective_material(m.id,m.body));
END $f$;

REVOKE ALL ON FUNCTION public.pp518_is_reserve(jsonb,jsonb),public.pp518_minutes(jsonb),
 public.pp518_project_reserves(uuid,jsonb),public.pp518_state_mentions(jsonb,text),
 public.pp518_reject_pending_progress(uuid,jsonb),public.pp518_reveal_private(uuid,uuid,text)
 FROM PUBLIC,anon,authenticated;

-- Candidate public boundary. The explicit local-staging grant is a separate
-- step; normal clients cannot invoke this until the access tests pass.
CREATE FUNCTION public.pp518_reveal_reserve(p_session_id uuid,p_snapshot_id uuid,p_block_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
BEGIN
 RETURN public.pp518_reveal_private(p_session_id,p_snapshot_id,p_block_id);
END $f$;
REVOKE ALL ON FUNCTION public.pp518_reveal_reserve(uuid,uuid,text) FROM PUBLIC,anon,authenticated;

DO $capability$
DECLARE src text; anchor constant text:=$a$'status',s.status,'participants'$a$;
BEGIN
 src:=pg_get_functiondef('public.get_teacher_live_snapshot(uuid)'::regprocedure);
 IF (length(src)-length(replace(src,anchor,'')))/length(anchor)<>1 OR strpos(src,'pp518_')>0
 THEN RAISE EXCEPTION 'PP518 incompatible teacher snapshot reader'; END IF;
 EXECUTE replace(src,anchor,$a$'status',s.status,'reserve_reveal_enabled',
   pg_catalog.has_function_privilege('authenticated','public.pp518_reveal_reserve(uuid,uuid,text)','EXECUTE'),'participants'$a$);
END $capability$;
