-- Run after migration against synthetic accounts.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $$
BEGIN
 IF public.get_lesson_feedback_eligible_ids(ARRAY[1,2,3,4,5,6]::bigint[])<>ARRAY[1,5]::bigint[] THEN RAISE EXCEPTION 'eligibility mismatch'; END IF;
 IF public.get_lesson_feedback_material_title(5) IS DISTINCT FROM 'Historical title' THEN RAISE EXCEPTION 'title mismatch'; END IF;
END $$;
INSERT INTO public.lesson_feedback(lesson_id,teacher_id,outcome,teacher_feedback) VALUES (5,auth.uid(),'completed_as_planned','');
INSERT INTO public.lesson_feedback(lesson_id,teacher_id,outcome,teacher_feedback) VALUES (5,auth.uid(),'partially_completed',E'Слова\n[pænθə]') ON CONFLICT(lesson_id) DO UPDATE SET outcome=EXCLUDED.outcome,teacher_feedback=EXCLUDED.teacher_feedback;
DO $$
DECLARE n bigint;
BEGIN
 IF (SELECT count(*) FROM public.lesson_feedback)<>1 OR (SELECT teacher_feedback FROM public.lesson_feedback WHERE lesson_id=5)<>E'Слова\n[pænθə]' THEN RAISE EXCEPTION 'upsert failed'; END IF;
 FOREACH n IN ARRAY ARRAY[2,3,4,6]::bigint[] LOOP
  BEGIN
   INSERT INTO public.lesson_feedback(lesson_id,teacher_id,outcome) VALUES(n,auth.uid(),'completed_as_planned');
   RAISE EXCEPTION 'ineligible insert succeeded: %',n;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
 BEGIN
  INSERT INTO public.lesson_feedback(lesson_id,teacher_id,outcome) VALUES(1,'20000000-0000-0000-0000-000000000002','completed_as_planned');
  RAISE EXCEPTION 'spoofed teacher';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000002',false);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.lesson_feedback) OR public.get_lesson_feedback_material_title(5) IS NOT NULL THEN RAISE EXCEPTION 'cross-tenant read'; END IF;
 UPDATE public.lesson_feedback SET teacher_feedback='bad' WHERE lesson_id=5;
 IF FOUND THEN RAISE EXCEPTION 'cross-tenant update'; END IF;
END $$;
RESET ROLE;
INSERT INTO public.fixture_access VALUES ('10000000-0000-0000-0000-000000000001','paused');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.lesson_feedback)<>1 OR cardinality(public.get_lesson_feedback_eligible_ids(ARRAY[5]::bigint[]))<>0 THEN RAISE EXCEPTION 'paused access'; END IF;
 BEGIN
  UPDATE public.lesson_feedback SET teacher_feedback='bad' WHERE lesson_id=5;
  IF FOUND THEN RAISE EXCEPTION 'paused update'; END IF;
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
UPDATE public.fixture_access SET mode='blocked';
SET ROLE authenticated;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.lesson_feedback) OR public.get_lesson_feedback_material_title(5) IS NOT NULL THEN RAISE EXCEPTION 'blocked read'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF has_table_privilege('anon','public.lesson_feedback','SELECT') OR has_table_privilege('anon','public.lesson_feedback','INSERT') OR has_table_privilege('anon','public.lesson_feedback','UPDATE') OR has_function_privilege('anon','public.get_lesson_feedback_material_title(bigint)','EXECUTE') OR has_function_privilege('anon','public.get_lesson_feedback_eligible_ids(bigint[])','EXECUTE') THEN RAISE EXCEPTION 'anon privileges'; END IF;
 IF (SELECT plain FROM public.calendar_live_notes WHERE lesson_id=5)<>'Original notes' OR (SELECT teacher_feedback FROM public.lesson_feedback WHERE lesson_id=5)<>E'Слова\n[pænθə]' THEN RAISE EXCEPTION 'unexpected mutation'; END IF;
END $$;
DELETE FROM public.lessons WHERE id=5;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM public.lesson_feedback) THEN RAISE EXCEPTION 'cascade failed'; END IF; END $$;
