-- #467 PRIVATE candidate: integrate effective material reads, preserving
-- existing authorization, projection and conditional readers. Writer is still
-- private; do not install on production or enable until transport tests pass.
BEGIN;
CREATE FUNCTION public.pp467_effective_material(p_snapshot_id uuid,p_original jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 SELECT effective_body INTO result FROM public.pp467_live_revisions
 WHERE snapshot_id=p_snapshot_id ORDER BY generation DESC LIMIT 1;
 IF FOUND THEN RETURN result; END IF;
 IF to_regprocedure('public.pp_live_effective_material(uuid,jsonb)') IS NULL THEN RETURN p_original; END IF;
 EXECUTE 'SELECT public.pp_live_effective_material($1,$2)' INTO result USING p_snapshot_id,p_original;
 RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.pp467_effective_material(uuid,jsonb) FROM PUBLIC,anon,authenticated;

-- The installed database may have the old append migration or only the
-- immutable snapshot readers. Verify every exact anchor before changing it.
DO $$
DECLARE item record; target regprocedure; original text; anchor text; replacement text;
BEGIN
 FOR item IN SELECT * FROM (VALUES
 ('public.get_teacher_live_snapshot(uuid)', $a$'body',m.body$a$, $a$'body',public.pp_live_effective_material(m.id,m.body)$a$, $a$'body',public.pp467_effective_material(m.id,m.body)$a$),
 ('public.get_public_student_lesson_material(uuid,bigint)', $a$THEN m.body ELSE$a$, $a$THEN public.pp_live_effective_material(m.id,m.body) ELSE$a$, $a$THEN public.pp467_effective_material(m.id,m.body) ELSE$a$),
 ('public.previous_snapshot_state(uuid,uuid,uuid)', $a$previous_material.body=current_material.body$a$, $a$public.pp_live_effective_material(previous_material.id,previous_material.body)=public.pp_live_effective_material(current_material.id,current_material.body)$a$, $a$public.pp467_effective_material(previous_material.id,previous_material.body)=public.pp467_effective_material(current_material.id,current_material.body)$a$)
 ) AS patches(signature,base_anchor,append_anchor,new_text)
 LOOP
  target:=to_regprocedure(item.signature);
  IF target IS NULL OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=target AND p.prosecdef AND p.proowner=(SELECT oid FROM pg_roles WHERE rolname=current_user))
  THEN RAISE EXCEPTION 'Unexpected reader owner/security: %',item.signature; END IF;
  original:=replace(pg_get_functiondef(target),chr(13),'');
  IF item.signature='public.get_public_student_lesson_material(uuid,bigint)' AND strpos(original,'public.pp_strip_private_material_notes(')=0
  THEN RAISE EXCEPTION 'Private material projection required'; END IF;
  anchor:=CASE WHEN strpos(original,item.append_anchor)>0 THEN item.append_anchor ELSE item.base_anchor END;
  IF length(original)-length(replace(original,anchor,''))<>length(anchor) OR strpos(original,'pp467_effective_material')>0
  THEN RAISE EXCEPTION 'Reader source drift: %',item.signature; END IF;
  EXECUTE replace(original,anchor,item.new_text);
 END LOOP;
 -- Shared answer validation must use exactly the same material as both readers.
 target:=to_regprocedure('public.pp384_effective_material(uuid,jsonb)');
 IF target IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=target AND NOT p.prosecdef AND p.proowner=(SELECT oid FROM pg_roles WHERE rolname=current_user))
  THEN RAISE EXCEPTION 'Unexpected #384 helper owner/security'; END IF;
  original:=replace(pg_get_functiondef(target),chr(13),'');
  anchor:=$a$ IF to_regprocedure('public.pp_live_effective_material(uuid,jsonb)') IS NULL THEN RETURN p_body; END IF;
 EXECUTE 'SELECT public.pp_live_effective_material($1,$2)' INTO result USING p_snapshot_id,p_body;
 RETURN result;$a$;
  -- Match the normalized server definition even from a CRLF checkout.
  anchor:=replace(anchor,chr(13),'');
  IF length(original)-length(replace(original,anchor,''))<>length(anchor) THEN RAISE EXCEPTION '#384 effective reader source drift'; END IF;
  EXECUTE replace(original,anchor,' RETURN public.pp467_effective_material(p_snapshot_id,p_body);');
 END IF;
 -- An old cached Builder must not append to an already revised snapshot.
 target:=to_regprocedure('public.apply_live_added_exercises(uuid,uuid,integer,integer)');
 IF target IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=target AND p.prosecdef AND p.proowner=(SELECT oid FROM pg_roles WHERE rolname=current_user))
  THEN RAISE EXCEPTION 'Unexpected append writer owner/security'; END IF;
  original:=replace(pg_get_functiondef(target),chr(13),'');
  anchor:=$a$ IF s.material_snapshot_id IS DISTINCT FROM p_snapshot_id THEN RAISE EXCEPTION 'Lesson material changed' USING ERRCODE='PT409'; END IF;$a$;
  IF length(original)-length(replace(original,anchor,''))<>length(anchor) THEN RAISE EXCEPTION 'Append writer source drift'; END IF;
  replacement:=anchor||chr(10)||$a$ IF EXISTS(SELECT 1 FROM public.pp467_live_revisions WHERE snapshot_id=p_snapshot_id) THEN RAISE EXCEPTION 'Refresh lesson editor' USING ERRCODE='PT409'; END IF;$a$;
  EXECUTE replace(original,anchor,replacement);
 END IF;
END $$;
COMMIT;
