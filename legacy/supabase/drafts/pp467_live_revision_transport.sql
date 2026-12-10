-- #467 PRIVATE candidate: acknowledge obsolete answer operations without
-- restoring a retired exercise or breaking the existing writer chain.
-- Requires the reader integration and #384 transport. No grants are changed.
BEGIN;
CREATE FUNCTION public.pp467_retired_block(p_snapshot_id uuid,p_block_id text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE result jsonb; retired_at integer; base_body jsonb;
BEGIN
 SELECT generation INTO retired_at FROM public.pp467_live_revisions
 WHERE snapshot_id=p_snapshot_id AND retired ? p_block_id ORDER BY generation LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF retired_at=1 THEN
  SELECT body INTO base_body FROM public.live_material_snapshots WHERE id=p_snapshot_id;
  IF to_regprocedure('public.pp_live_effective_material(uuid,jsonb)') IS NOT NULL THEN
   EXECUTE 'SELECT public.pp_live_effective_material($1,$2)' INTO base_body USING p_snapshot_id,base_body;
  END IF;
 ELSE
  SELECT effective_body INTO base_body FROM public.pp467_live_revisions
  WHERE snapshot_id=p_snapshot_id AND generation=retired_at-1;
 END IF;
 SELECT b INTO result FROM jsonb_array_elements(base_body->'blocks') b
 WHERE b->>'id'=p_block_id AND coalesce(b->>'hiddenFromStudent','false')<>'true'
 AND coalesce(b->>'scope','lesson')<>'homework';
 RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.pp467_retired_block(uuid,text) FROM PUBLIC,anon,authenticated;

DO $$
DECLARE target regprocedure; original text; anchor text; replacement text;
BEGIN
 target:=to_regprocedure('public.pp384_send_transport(uuid,uuid,uuid,uuid,uuid,bigint,uuid,uuid,bigint,jsonb,uuid)');
 IF target IS NULL OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=target AND p.prosecdef AND p.proowner=(SELECT oid FROM pg_roles WHERE rolname=current_user))
 THEN RAISE EXCEPTION 'Unexpected transport owner/security'; END IF;
 original:=replace(pg_get_functiondef(target),chr(13),'');
 anchor:=$a$ IF block IS NULL THEN RAISE EXCEPTION 'Answer target unavailable' USING ERRCODE='22023'; END IF;$a$;
 IF length(original)-length(replace(original,anchor,''))<>length(anchor) THEN RAISE EXCEPTION 'Transport source drift'; END IF;
 -- Validate against the historical exercise before entering the original
 -- receipt/chain logic. Arbitrary unknown IDs still fail.
 EXECUTE replace(original,anchor,$a$ IF block IS NULL THEN block:=public.pp467_retired_block(p_snapshot_id,p_intent->>'block'); END IF;
 IF block IS NULL THEN RAISE EXCEPTION 'Answer target unavailable' USING ERRCODE='22023'; END IF;$a$);

 target:=to_regprocedure('public.pp384_apply_answer_op_internal(uuid,uuid,uuid,uuid,uuid,jsonb,boolean)');
 IF target IS NULL OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=target AND NOT p.prosecdef AND p.proowner=(SELECT oid FROM pg_roles WHERE rolname=current_user))
 THEN RAISE EXCEPTION 'Unexpected answer writer owner/security'; END IF;
 original:=replace(pg_get_functiondef(target),chr(13),'');
 anchor:=$a$ THEN RAISE EXCEPTION 'Answer target unavailable' USING ERRCODE='22023'; END IF;$a$;
 IF length(original)-length(replace(original,anchor,''))<>length(anchor) THEN RAISE EXCEPTION 'Answer writer source drift'; END IF;
 original:=replace(original,anchor,$a$ AND public.pp467_retired_block(p_snapshot_id,p_op->>'block') IS NULL
 THEN RAISE EXCEPTION 'Answer target unavailable' USING ERRCODE='22023'; END IF;$a$);
 anchor:=$a$ INSERT INTO public.pp384_answer_versions(session_id,snapshot_id,student_id,revision,barrier)$a$;
 IF length(original)-length(replace(original,anchor,''))<>length(anchor) THEN RAISE EXCEPTION 'Receipt boundary source drift'; END IF;
 replacement:=$a$ IF public.pp467_retired_block(p_snapshot_id,p_op->>'block') IS NOT NULL THEN
  IF jsonb_typeof(p_op->'base') IS DISTINCT FROM 'number' OR (p_op->>'base') !~ '^[0-9]{1,16}$'
   OR (p_op->>'base')::bigint>progress.revision
  THEN RAISE EXCEPTION 'Invalid obsolete operation revision' USING ERRCODE='22023'; END IF;
  INSERT INTO public.pp384_answer_receipts(session_id,snapshot_id,student_id,operation_id,actor,operation,outcome,revision)
  VALUES(p_session_id,p_snapshot_id,p_student_id,p_operation_id,actor_role,p_op,'superseded',progress.revision);
  RETURN jsonb_build_object('status','superseded','duplicate',false,'state',progress.state,'revision',progress.revision,'operationRevision',progress.revision);
 END IF;
$a$||anchor;
 EXECUTE replace(original,anchor,replacement);
 -- Old cached legacy clients must also be unable to restore retired IDs.
 -- Preserve their existing permission, revision and protocol checks.
 target:=to_regprocedure('public.save_snapshot_progress(uuid,uuid,uuid,bigint,jsonb,uuid)');
 IF target IS NULL OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=target AND p.prosecdef AND p.proowner=(SELECT oid FROM pg_roles WHERE rolname=current_user))
 THEN RAISE EXCEPTION 'Unexpected legacy writer owner/security'; END IF;
 original:=replace(pg_get_functiondef(target),chr(13),'');
 anchor:=$a$ INSERT INTO public.live_snapshot_progress(session_id,snapshot_id,student_id,state)$a$;
 IF length(original)-length(replace(original,anchor,''))<>length(anchor) THEN RAISE EXCEPTION 'Legacy progress writer source drift'; END IF;
 replacement:=$a$ IF EXISTS(SELECT 1 FROM public.pp467_live_revisions WHERE snapshot_id=p_snapshot_id) THEN
  p_state:=public.pp467_reconcile_progress(p_state,
   (SELECT coalesce(jsonb_agg(x.value),'[]'::jsonb) FROM public.pp467_live_revisions r CROSS JOIN LATERAL jsonb_array_elements(r.retired) x(value) WHERE r.snapshot_id=p_snapshot_id),
   (SELECT coalesce(jsonb_agg(b->>'id' ORDER BY ord),'[]'::jsonb)
    FROM public.live_material_snapshots m CROSS JOIN LATERAL jsonb_array_elements(public.pp467_effective_material(m.id,m.body)->'blocks') WITH ORDINALITY AS x(b,ord)
    WHERE m.id=p_snapshot_id AND coalesce(b->>'hiddenFromStudent','false')<>'true' AND coalesce(b->>'scope','lesson')<>'homework'));
 END IF;
$a$||anchor;
 EXECUTE replace(original,anchor,replacement);
END $$;
COMMIT;
