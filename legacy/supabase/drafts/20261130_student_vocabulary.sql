-- Draft only. Review in isolated Supabase, then explicitly authorize activation.
BEGIN;
CREATE TABLE public.student_vocabulary_documents(
 student_id uuid PRIMARY KEY REFERENCES public.students(id) ON DELETE CASCADE,
 words jsonb NOT NULL DEFAULT '[]'::jsonb,
 revision bigint NOT NULL DEFAULT 0,
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(jsonb_typeof(words)='array')
);
ALTER TABLE public.student_vocabulary_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_vocabulary_documents FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.get_secure_student_vocabulary(p_access_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sid uuid:=public.notebook_token_student(p_access_token); result jsonb;
BEGIN
 SELECT jsonb_build_object('words',d.words,'revision',d.revision) INTO result FROM public.student_vocabulary_documents d WHERE d.student_id=sid;
 RETURN coalesce(result,jsonb_build_object('words','[]'::jsonb,'revision',0));
END;$$;
CREATE FUNCTION public.save_secure_student_vocabulary(p_access_token uuid,p_words jsonb,p_expected_revision bigint)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sid uuid:=public.notebook_token_student(p_access_token); next_rev bigint;
BEGIN
 IF p_words IS NULL OR jsonb_typeof(p_words)<>'array' OR p_expected_revision IS NULL OR p_expected_revision<0 OR octet_length(p_words::text)>524288 THEN RAISE EXCEPTION 'Invalid vocabulary' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(p_words)>1000 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_words) AS a(w)
  WHERE jsonb_typeof(w)<>'object' OR jsonb_typeof(w->'word') IS DISTINCT FROM 'string' OR jsonb_typeof(w->'ipa') IS DISTINCT FROM 'string' OR jsonb_typeof(w->'translation') IS DISTINCT FROM 'string'
   OR length(btrim(w->>'word')) NOT BETWEEN 1 AND 300 OR length(w->>'ipa')>500 OR length(w->>'translation')>500
   OR (w - 'word' - 'ipa' - 'translation') <> '{}'::jsonb)
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_words) AS a(w) GROUP BY lower(btrim(w->>'word')) HAVING count(*)>1)
 THEN RAISE EXCEPTION 'Invalid vocabulary words' USING ERRCODE='22023'; END IF;
 INSERT INTO public.student_vocabulary_documents(student_id) VALUES(sid) ON CONFLICT DO NOTHING;
 UPDATE public.student_vocabulary_documents SET words=p_words,revision=revision+1,updated_at=now() WHERE student_id=sid AND revision=p_expected_revision RETURNING revision INTO next_rev;
 IF next_rev IS NULL THEN RAISE EXCEPTION 'Vocabulary revision conflict' USING ERRCODE='PT409'; END IF;
 RETURN next_rev;
END;$$;
CREATE FUNCTION public.add_secure_student_vocabulary_word(p_access_token uuid,p_word text)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sid uuid:=public.notebook_token_student(p_access_token); current_words jsonb; rev bigint; normalized text:=btrim(p_word);
BEGIN
 IF normalized IS NULL OR length(normalized) NOT BETWEEN 1 AND 300 THEN RAISE EXCEPTION 'Invalid word' USING ERRCODE='22023'; END IF;
 INSERT INTO public.student_vocabulary_documents(student_id) VALUES(sid) ON CONFLICT DO NOTHING;
 SELECT words,revision INTO current_words,rev FROM public.student_vocabulary_documents WHERE student_id=sid FOR UPDATE;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(current_words) AS a(w) WHERE lower(btrim(w->>'word'))=lower(normalized)) THEN RETURN rev; END IF;
 IF jsonb_array_length(current_words)>=1000 THEN RAISE EXCEPTION 'Vocabulary limit' USING ERRCODE='22023'; END IF;
 UPDATE public.student_vocabulary_documents SET words=words||jsonb_build_array(jsonb_build_object('word',normalized,'ipa','','translation','')),revision=revision+1,updated_at=now() WHERE student_id=sid RETURNING revision INTO rev;
 RETURN rev;
END;$$;
REVOKE ALL ON FUNCTION public.get_secure_student_vocabulary(uuid),public.save_secure_student_vocabulary(uuid,jsonb,bigint),public.add_secure_student_vocabulary_word(uuid,text) FROM PUBLIC,anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
