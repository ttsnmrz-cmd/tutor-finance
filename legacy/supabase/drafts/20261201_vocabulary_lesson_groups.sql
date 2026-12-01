-- DRAFT ONLY. Apply to a disposable database first. Explicitly approve production activation.
-- Backwards compatible: existing words and older three-field clients are retained.
BEGIN;
CREATE OR REPLACE FUNCTION public.get_secure_student_vocabulary(p_access_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sid uuid:=public.notebook_token_student(p_access_token); result jsonb;
BEGIN
 SELECT jsonb_build_object('words',d.words,'revision',d.revision) INTO result FROM public.student_vocabulary_documents d WHERE d.student_id=sid;
 RETURN coalesce(result,jsonb_build_object('words','[]'::jsonb,'revision',0)) || jsonb_build_object('supportsLessonGroups',true);
END;$$;
CREATE OR REPLACE FUNCTION public.save_secure_student_vocabulary(p_access_token uuid,p_words jsonb,p_expected_revision bigint)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sid uuid:=public.notebook_token_student(p_access_token); next_rev bigint;
BEGIN
 IF p_words IS NULL OR jsonb_typeof(p_words)<>'array' OR p_expected_revision IS NULL OR p_expected_revision<0 OR octet_length(p_words::text)>524288 THEN RAISE EXCEPTION 'Invalid vocabulary' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(p_words)>1000 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_words) AS a(w)
  WHERE jsonb_typeof(w)<>'object' OR jsonb_typeof(w->'word') IS DISTINCT FROM 'string' OR jsonb_typeof(w->'ipa') IS DISTINCT FROM 'string' OR jsonb_typeof(w->'translation') IS DISTINCT FROM 'string'
   OR length(btrim(w->>'word')) NOT BETWEEN 1 AND 300 OR length(w->>'ipa')>500 OR length(w->>'translation')>500
   OR (w - 'word' - 'ipa' - 'translation' - 'lessons') <> '{}'::jsonb
   OR (w ? 'lessons' AND jsonb_typeof(w->'lessons') IS DISTINCT FROM 'array'))
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_words) AS a(w) GROUP BY lower(btrim(w->>'word')) HAVING count(*)>1)
 THEN RAISE EXCEPTION 'Invalid vocabulary words' USING ERRCODE='22023'; END IF;
 -- Lesson references are private organizational labels, never authorization claims.
 IF EXISTS (
  SELECT 1 FROM jsonb_array_elements(p_words) AS a(w)
  WHERE CASE WHEN w ? 'lessons' THEN jsonb_array_length(w->'lessons')>100 ELSE false END
   OR EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(w->'lessons','[]'::jsonb)) AS b(g)
    WHERE jsonb_typeof(g)<>'object'
     OR jsonb_typeof(g->'id') IS DISTINCT FROM 'string'
     OR jsonb_typeof(g->'title') IS DISTINCT FROM 'string'
     OR length(g->>'id') NOT BETWEEN 1 AND 200
     OR (g->>'id') !~ '^(lesson|homework):.+
 UPDATE public.student_vocabulary_documents AS d
 SET words=(SELECT coalesce(jsonb_agg(
   CASE WHEN a.w ? 'lessons' OR old.w IS NULL OR NOT (old.w ? 'lessons') THEN a.w
        ELSE a.w || jsonb_build_object('lessons',old.w->'lessons') END ORDER BY a.ordinal),'[]'::jsonb)
   FROM jsonb_array_elements(p_words) WITH ORDINALITY AS a(w,ordinal)
   LEFT JOIN LATERAL (SELECT b.w FROM jsonb_array_elements(d.words) AS b(w)
     WHERE lower(btrim(b.w->>'word'))=lower(btrim(a.w->>'word')) LIMIT 1) AS old ON true),
 revision=d.revision+1,updated_at=now()
 WHERE d.student_id=sid AND d.revision=p_expected_revision RETURNING d.revision INTO next_rev;
 IF next_rev IS NULL THEN RAISE EXCEPTION 'Vocabulary revision conflict' USING ERRCODE='PT409'; END IF;
 RETURN next_rev;
END;$$;

     OR length(btrim(g->>'title')) NOT BETWEEN 1 AND 300
     OR (g-'id'-'title') <> '{}'::jsonb)
   OR EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(w->'lessons','[]'::jsonb)) AS b(g) GROUP BY g->>'id' HAVING count(*)>1)
 ) THEN RAISE EXCEPTION 'Invalid vocabulary lesson groups' USING ERRCODE='22023'; END IF;
 INSERT INTO public.student_vocabulary_documents(student_id) VALUES(sid) ON CONFLICT DO NOTHING;
 UPDATE public.student_vocabulary_documents SET words=p_words,revision=revision+1,updated_at=now() WHERE student_id=sid AND revision=p_expected_revision RETURNING revision INTO next_rev;
 IF next_rev IS NULL THEN RAISE EXCEPTION 'Vocabulary revision conflict' USING ERRCODE='PT409'; END IF;
 RETURN next_rev;
END;$$;
NOTIFY pgrst,'reload schema';
COMMIT;
