-- Isolated cloud staging only. Apply activation migration first.
BEGIN;
DO $test$
DECLARE m google_calendar_private.teacher_calendar_mode; before_rows jsonb; result jsonb; g bigint;
BEGIN
 SELECT t.* INTO STRICT m FROM google_calendar_private.teacher_calendar_mode t JOIN public.lessons l ON l.teacher_id=t.teacher_id WHERE l.id=19 AND l.student='Alex' AND t.mode='native' AND t.setup='authorized';
 SELECT jsonb_agg(to_jsonb(l) ORDER BY l.id) INTO before_rows FROM public.lessons l WHERE l.teacher_id=m.teacher_id;
 g:=m.generation;
 IF has_function_privilege('authenticated','public.pp_google_calendar_activate(uuid,uuid,text,bigint,text)','EXECUTE') OR has_function_privilege('anon','public.pp_google_calendar_activate(uuid,uuid,text,bigint,text)','EXECUTE') THEN RAISE EXCEPTION 'FAIL unsafe grant'; END IF;
 BEGIN
  PERFORM public.pp_google_calendar_activate(m.teacher_id,m.connection_id,m.calendar_id,g-1,repeat('a',64));
  RAISE EXCEPTION 'FAIL stale activation';
 EXCEPTION WHEN serialization_failure THEN NULL;
 END;
 result:=public.pp_google_calendar_activate(m.teacher_id,m.connection_id,m.calendar_id,g,repeat('a',64));
 IF result->>'mode'<>'google' OR result->>'setup'<>'active' OR (result->>'generation')::bigint<>g+1 THEN RAISE EXCEPTION 'FAIL activation'; END IF;
 IF (SELECT jsonb_agg(to_jsonb(l) ORDER BY l.id) FROM public.lessons l WHERE l.teacher_id=m.teacher_id) IS DISTINCT FROM before_rows THEN RAISE EXCEPTION 'FAIL lesson mutation'; END IF;
 BEGIN
  PERFORM public.pp_google_calendar_activate(m.teacher_id,m.connection_id,m.calendar_id,g+1,repeat('a',64));
  RAISE EXCEPTION 'FAIL repeated activation';
 EXCEPTION WHEN serialization_failure THEN NULL;
 END;
END $test$;
ROLLBACK;
SELECT 'PASS: explicit activation, stale and repeated rejected, lessons unchanged; rolled back' AS result;
