-- Read-only presentation overlay. Never updates assignments or source materials.
BEGIN;

CREATE FUNCTION public.pp_homework_normalize_display_text(value text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT btrim(regexp_replace(value,'[[:space:]]+',' ','g'));
$$;

-- Conservative allowlist: plain text, basic text emphasis and paragraph breaks.
-- Never import arbitrary HTML, attributes, embedded assets, fields or tables.
CREATE FUNCTION public.pp_homework_simple_display(block jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE entry jsonb:=block#>'{editorFormatting,content}'; markup text; stripped text;
BEGIN
 IF jsonb_typeof(block->'content') IS DISTINCT FROM 'string' THEN RETURN false; END IF;
 IF entry IS NULL THEN RETURN true; END IF;
 IF jsonb_typeof(entry) IS DISTINCT FROM 'object'
    OR entry->>'plain' IS DISTINCT FROM block->>'content'
    OR jsonb_typeof(entry->'html') IS DISTINCT FROM 'string'
    OR (entry-'plain'-'html')<>'{}'::jsonb THEN RETURN false; END IF;
 markup:=entry->>'html';
 stripped:=regexp_replace(markup,'</?(p|div)>|<br[[:space:]]*/?>',' ','gi');
 stripped:=regexp_replace(stripped,'</?(b|strong|i|em|u|s|strike|span)>','','gi');
 IF stripped ~ '[<>]' THEN RETURN false; END IF;
 -- Basic HTML entities, no arbitrary entity interpretation.
 stripped:=replace(replace(replace(replace(replace(stripped,'&nbsp;',' '),'&quot;','"'),'&#39;',chr(39)),'&lt;','<'),'&gt;','>');
 stripped:=replace(stripped,'&amp;','&');
 RETURN public.pp_homework_normalize_display_text(stripped)=public.pp_homework_normalize_display_text(block->>'content');
END; $$;

CREATE FUNCTION public.pp_homework_display_overlay(visible_plan jsonb,original_plan jsonb,source_plan jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE visible jsonb; original jsonb; fresh jsonb; result jsonb:='[]'::jsonb; n integer;
BEGIN
 IF jsonb_typeof(visible_plan->'blocks') IS DISTINCT FROM 'array'
 OR jsonb_typeof(original_plan->'blocks') IS DISTINCT FROM 'array'
 OR jsonb_typeof(source_plan->'blocks') IS DISTINCT FROM 'array' THEN RETURN visible_plan; END IF;
 FOR visible IN SELECT value FROM jsonb_array_elements(visible_plan->'blocks') LOOP
  SELECT count(*) INTO n FROM jsonb_array_elements(original_plan->'blocks') x WHERE x->>'id'=visible->>'id';
  IF n=1 THEN SELECT x INTO original FROM jsonb_array_elements(original_plan->'blocks') x WHERE x->>'id'=visible->>'id'; ELSE original:=NULL; END IF;
  SELECT count(*) INTO n FROM jsonb_array_elements(source_plan->'blocks') x WHERE x->>'id'=visible->>'id';
  IF n=1 THEN SELECT x INTO fresh FROM jsonb_array_elements(source_plan->'blocks') x WHERE x->>'id'=visible->>'id'; ELSE fresh:=NULL; END IF;
  IF original IS NOT NULL AND fresh IS NOT NULL
   AND (original-'content'-'editorFormatting')=(fresh-'content'-'editorFormatting')
   AND coalesce(original->'editorFormatting','{}'::jsonb)-'content'=coalesce(fresh->'editorFormatting','{}'::jsonb)-'content'
   AND visible->>'content'=original->>'content'
   AND public.pp_homework_normalize_display_text(original->>'content')=public.pp_homework_normalize_display_text(fresh->>'content')
   AND public.pp_homework_simple_display(original) AND public.pp_homework_simple_display(fresh)
   AND (original->'content' IS DISTINCT FROM fresh->'content' OR original#>'{editorFormatting,content}' IS DISTINCT FROM fresh#>'{editorFormatting,content}')
  THEN
   visible:=jsonb_set(visible,'{content}',fresh->'content');
   IF fresh#>'{editorFormatting,content}' IS NOT NULL THEN
    visible:=jsonb_set(visible,'{editorFormatting}',coalesce(visible->'editorFormatting','{}'::jsonb)||jsonb_build_object('content',fresh#>'{editorFormatting,content}'));
   ELSE
    visible:=visible#-'{editorFormatting,content}';
   END IF;
  END IF;
  result:=result||jsonb_build_array(visible);
 END LOOP;
 RETURN jsonb_set(visible_plan,'{blocks}',result);
END; $$;

-- Existing access checks and filtered student projection remain authoritative.
CREATE FUNCTION public.get_secure_student_homework_display_material(p_access_token uuid,p_assignment_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; snapshot jsonb; source jsonb; sid uuid:=public.notebook_token_student(p_access_token);
BEGIN
 result:=public.get_secure_student_homework_practice_material(p_access_token,p_assignment_id);
 IF result IS NULL OR jsonb_typeof(result->'plan'->'blocks') IS DISTINCT FROM 'array' THEN RETURN result; END IF;
 SELECT h.material_snapshot,p.body INTO snapshot,source
 FROM public.homework_assignments h
 JOIN public.students s ON s.id=h.student_id AND s.teacher_id=h.teacher_id AND NOT s.archived
 LEFT JOIN public.teaching_lesson_plans p ON p.id=h.material_plan_id AND p.teacher_id=h.teacher_id
 WHERE h.id=p_assignment_id AND h.student_id=sid;
 IF snapshot IS NULL THEN RAISE EXCEPTION 'Homework unavailable' USING ERRCODE='42501'; END IF;
 IF source IS NULL THEN RETURN result; END IF;
 RETURN jsonb_set(result,'{plan}',public.pp_homework_display_overlay(result->'plan',snapshot,source));
END; $$;

-- Teacher review uses the same overlay, but only for the authenticated owner.
CREATE FUNCTION public.get_teacher_homework_display_plan(p_assignment_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE snapshot jsonb; source jsonb;
BEGIN
 SELECT h.material_snapshot,p.body INTO snapshot,source
 FROM public.homework_assignments h
 LEFT JOIN public.teaching_lesson_plans p ON p.id=h.material_plan_id AND p.teacher_id=h.teacher_id
 WHERE h.id=p_assignment_id AND h.teacher_id=auth.uid();
 IF snapshot IS NULL THEN RAISE EXCEPTION 'Homework unavailable' USING ERRCODE='42501'; END IF;
 RETURN public.pp_homework_display_overlay(snapshot,snapshot,source);
END; $$;

REVOKE ALL ON FUNCTION public.pp_homework_normalize_display_text(text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.pp_homework_simple_display(jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.pp_homework_display_overlay(jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.get_secure_student_homework_display_material(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_secure_student_homework_display_material(uuid,uuid) TO anon,authenticated;
REVOKE ALL ON FUNCTION public.get_teacher_homework_display_plan(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_teacher_homework_display_plan(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
