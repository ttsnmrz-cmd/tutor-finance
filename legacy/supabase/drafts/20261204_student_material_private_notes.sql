-- DRAFT ONLY. Do not apply to production until staged and explicitly approved.
-- Based on owner-supplied pg_get_functiondef output, 2026-12-04.
-- Preserve all existing authorization, grading, grants and conditional read wrappers.
-- Import-only metadata (including unresolved note-only media requests) is never part of student presentation. Actual media paths in visible content are retained.
BEGIN;
CREATE FUNCTION public.pp_strip_private_material_notes(p_value jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE STRICT SET search_path='' AS $$
DECLARE result jsonb; kind text:=jsonb_typeof(p_value); serialized text;
BEGIN
 -- JSONB serializes these ASCII object keys literally, immediately followed by a colon.
 -- A textual match inside a string may cause extra work, never skip a private key.
 -- Serialize once; literal searches avoid the regular expression engine.
 IF kind NOT IN ('object','array') THEN RETURN p_value; END IF;
 serialized:=p_value::text;
 IF strpos(serialized,'"teacherNote":')=0
    AND strpos(serialized,'"teacherNotes":')=0
    AND strpos(serialized,'"privateNotes":')=0
    AND strpos(serialized,'"typeConversionBackups":')=0
    AND strpos(serialized,'"mediaRequests":')=0
    AND strpos(serialized,'"inlineMediaSources":')=0
    AND strpos(serialized,'"exchangeFiles":')=0 THEN
  RETURN p_value;
 END IF;
 CASE kind
 WHEN 'object' THEN
  SELECT coalesce(jsonb_object_agg(k,public.pp_strip_private_material_notes(v)),'{}'::jsonb)
   INTO result FROM jsonb_each(p_value) AS e(k,v)
   WHERE k NOT IN ('teacherNote','teacherNotes','privateNotes','typeConversionBackups','mediaRequests','inlineMediaSources','exchangeFiles');
 WHEN 'array' THEN
  SELECT coalesce(jsonb_agg(public.pp_strip_private_material_notes(v) ORDER BY ord),'[]'::jsonb)
   INTO result FROM jsonb_array_elements(p_value) WITH ORDINALITY AS e(v,ord);
 ELSE RETURN p_value;
 END CASE;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.pp_strip_private_material_notes(jsonb) FROM PUBLIC,anon,authenticated;

-- Patch only the returned plan expression, leaving all other source text unchanged.
-- Fail closed if either reader no longer has the inspected source shape or owner.
DO $$
DECLARE
 target regprocedure; original text; patched text; opening text; closing text;
 owner_oid oid; is_definer boolean;
BEGIN
 FOR target,opening,closing IN
  SELECT * FROM (VALUES
   ('public.get_public_student_lesson_material(uuid,bigint)'::regprocedure,
    $s$'plan',jsonb_set(src.body-'teacherNote'-'privateNotes'$s$,
    $s$ ),'[]'::jsonb)))
 FROM public.live_sessions s$s$),
   ('public.get_public_student_homework_material(uuid,uuid)'::regprocedure,
    $s$'plan', jsonb_set(
        h.material_snapshot - 'teacherNote' - 'privateNotes'$s$,
    $s$    )
 )
 FROM public.homework_assignments h$s$)
  ) AS targets(signature,open_anchor,close_anchor)
 LOOP
  SELECT p.proowner,p.prosecdef INTO STRICT owner_oid,is_definer FROM pg_proc p WHERE p.oid=target;
  IF NOT is_definer OR owner_oid<>(SELECT oid FROM pg_roles WHERE rolname=current_user) THEN
   RAISE EXCEPTION 'Unexpected reader owner/security: %',target;
  END IF;
  original:=replace(pg_get_functiondef(target),chr(13),'');
  opening:=replace(opening,chr(13),'');
  closing:=replace(closing,chr(13),'');
  IF (length(original)-length(replace(original,opening,'')))<>length(opening)
     OR (length(original)-length(replace(original,closing,'')))<>length(closing)
     OR strpos(original,'pp_strip_private_material_notes')>0 THEN
   RAISE EXCEPTION 'Reader source changed; re-inspect before patching %',target;
  END IF;
  patched:=replace(original,opening,replace(opening,'jsonb_set(','public.pp_strip_private_material_notes(jsonb_set('));
  -- Insert the matching close paren immediately before the outer jsonb_build_object close.
  IF target='public.get_public_student_lesson_material(uuid,bigint)'::regprocedure THEN
   patched:=replace(patched,closing,replace(closing,$s$),'[]'::jsonb)))$s$,$s$),'[]'::jsonb))))$s$));
  ELSE
   patched:=replace(patched,closing,overlay(closing placing '))' from strpos(closing,')') for 1));
  END IF;
  IF patched=original OR strpos(patched,'public.pp_strip_private_material_notes(jsonb_set(')=0 THEN
   RAISE EXCEPTION 'Patch failed: %',target;
  END IF;
  EXECUTE patched;
 END LOOP;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
