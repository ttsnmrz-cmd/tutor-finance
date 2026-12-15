-- DRAFT ONLY: no automatic migration or production activation.
-- Requires the existing vocabulary and source-persistence drafts in the target schema.
BEGIN;
ALTER TABLE public.student_vocabulary_documents
 ADD COLUMN meaning_groups jsonb NOT NULL DEFAULT '{}'::jsonb,
 ADD CONSTRAINT student_vocabulary_meaning_groups_object CHECK(jsonb_typeof(meaning_groups)='object');

-- Legacy readers still receive exactly word/ipa/translation. Legacy writers must
-- not silently change the projected first meaning or remove a rich word.
-- New writers update the projection and group together under the same row lock.
CREATE FUNCTION public.guard_student_vocabulary_meaning_projection()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE g record; primary_word jsonb; primary_meaning jsonb;
BEGIN
 FOR g IN SELECT key,value FROM jsonb_each(NEW.meaning_groups) LOOP
  primary_word:=NULL;
  SELECT w INTO primary_word FROM jsonb_array_elements(NEW.words) a(w)
  WHERE lower(btrim(w->>'word'))=g.key;
  primary_meaning:=g.value->0;
  IF primary_word IS NULL OR primary_meaning IS NULL
   OR primary_word->'ipa' IS DISTINCT FROM primary_meaning->'ipa'
   OR primary_word->'translation' IS DISTINCT FROM primary_meaning->'translation'
  THEN RAISE EXCEPTION 'This word has additional meanings. Reload the current vocabulary.' USING ERRCODE='PT409'; END IF;
 END LOOP;
 RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION public.guard_student_vocabulary_meaning_projection() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER student_vocabulary_guard_meaning_projection
 BEFORE UPDATE OF words,meaning_groups ON public.student_vocabulary_documents
 FOR EACH ROW EXECUTE FUNCTION public.guard_student_vocabulary_meaning_projection();

CREATE FUNCTION public.get_secure_student_vocabulary_v2(p_access_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sid uuid:=public.notebook_token_student(p_access_token); result jsonb;
BEGIN
 SELECT jsonb_build_object('words',d.words,'meaningGroups',d.meaning_groups,'revision',d.revision)
 INTO result FROM public.student_vocabulary_documents d WHERE d.student_id=sid;
 RETURN coalesce(result,jsonb_build_object('words','[]'::jsonb,'meaningGroups','{}'::jsonb,'revision',0));
END;$$;

-- Explicit replacement of ONE word's meanings. An empty array explicitly removes
-- that word and all its meanings; the ordinary metadata trigger handles deletion.
-- An existing legacy row must be included by the client when adding to it, unless
-- the learner explicitly chooses to replace/delete that original meaning.
-- Each meaning has a personal UUID; the optional reference ID is not its identity.
CREATE FUNCTION public.save_secure_student_vocabulary_meanings(
 p_access_token uuid,p_word text,p_meanings jsonb,p_expected_revision bigint,
 p_source_kind text DEFAULT NULL,p_source_ref uuid DEFAULT NULL,p_snapshot_id uuid DEFAULT NULL
) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sid uuid:=public.notebook_token_student(p_access_token);
 normalized text:=lower(btrim(p_word)); display_word text:=btrim(p_word);
 before_words jsonb; before_groups jsonb; next_words jsonb; next_groups jsonb;
 projection jsonb; rev bigint; exists_word boolean;
BEGIN
 IF normalized IS NULL OR length(normalized) NOT BETWEEN 1 AND 300
  OR length(display_word)>300 OR p_expected_revision IS NULL OR p_expected_revision<0
  OR p_meanings IS NULL OR jsonb_typeof(p_meanings) IS DISTINCT FROM 'array'
  OR octet_length(p_meanings::text)>262144
 THEN RAISE EXCEPTION 'Invalid vocabulary meaning group' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(p_meanings)>50 THEN RAISE EXCEPTION 'Vocabulary meaning limit' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_meanings) a(m)
  WHERE jsonb_typeof(m) IS DISTINCT FROM 'object'
   OR jsonb_typeof(m->'id') IS DISTINCT FROM 'string'
   OR (m->>'id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   OR jsonb_typeof(m->'ipa') IS DISTINCT FROM 'string' OR length(m->>'ipa')>500
   OR jsonb_typeof(m->'translation') IS DISTINCT FROM 'string' OR length(m->>'translation')>500
   OR jsonb_typeof(m->'definition') IS DISTINCT FROM 'string' OR length(m->>'definition')>2000
   OR jsonb_typeof(m->'example') IS DISTINCT FROM 'string' OR length(m->>'example')>2000
   OR jsonb_typeof(m->'pos') IS DISTINCT FROM 'string' OR length(m->>'pos')>80
   OR jsonb_typeof(m->'level') IS DISTINCT FROM 'string' OR (m->>'level') NOT IN ('','A1','A2','B1','B2','C1','C2')
   OR jsonb_typeof(m->'language') IS DISTINCT FROM 'string' OR (m->>'language') NOT IN ('','en','ru','pl')
   OR jsonb_typeof(m->'sourceSenseId') IS DISTINCT FROM 'string' OR length(m->>'sourceSenseId')>200
   OR (m-'id'-'ipa'-'translation'-'definition'-'example'-'pos'-'level'-'language'-'sourceSenseId')<>'{}'::jsonb
 ) OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_meanings) a(m) GROUP BY m->>'id' HAVING count(*)>1)
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_meanings) a(m)
  GROUP BY m->>'language',lower(btrim(m->>'translation')),lower(btrim(m->>'definition')),lower(btrim(m->>'pos'))
  HAVING count(*)>1)
 THEN RAISE EXCEPTION 'Invalid or duplicate vocabulary meanings' USING ERRCODE='22023'; END IF;
 IF (p_source_kind IS NULL AND (p_source_ref IS NOT NULL OR p_snapshot_id IS NOT NULL))
  OR (p_source_kind IS NOT NULL AND (p_source_ref IS NULL OR jsonb_array_length(p_meanings)=0))
 THEN RAISE EXCEPTION 'Invalid vocabulary source' USING ERRCODE='22023'; END IF;
 INSERT INTO public.student_vocabulary_documents(student_id) VALUES(sid) ON CONFLICT DO NOTHING;
 SELECT d.words,d.meaning_groups,d.revision INTO before_words,before_groups,rev
 FROM public.student_vocabulary_documents d WHERE d.student_id=sid FOR UPDATE;
 IF rev<>p_expected_revision THEN RAISE EXCEPTION 'Vocabulary revision conflict' USING ERRCODE='PT409'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_each(before_groups) g(k,v)
  CROSS JOIN LATERAL jsonb_array_elements(g.v) b(m)
  JOIN jsonb_array_elements(p_meanings) a(n) ON m->>'id'=n->>'id'
  WHERE g.k<>normalized)
 THEN RAISE EXCEPTION 'Duplicate personal meaning identity' USING ERRCODE='22023'; END IF;
 exists_word:=EXISTS(SELECT 1 FROM jsonb_array_elements(before_words) a(w) WHERE lower(btrim(w->>'word'))=normalized);
 IF jsonb_array_length(p_meanings)=0 THEN
  next_groups:=before_groups-normalized;
  SELECT coalesce(jsonb_agg(w ORDER BY ord),'[]'::jsonb) INTO next_words
  FROM jsonb_array_elements(before_words) WITH ORDINALITY a(w,ord)
  WHERE lower(btrim(w->>'word'))<>normalized;
 ELSE
  projection:=jsonb_build_object('word',display_word,'ipa',p_meanings->0->>'ipa','translation',p_meanings->0->>'translation');
  next_groups:=jsonb_set(before_groups,ARRAY[normalized],p_meanings,true);
  IF exists_word THEN
   SELECT coalesce(jsonb_agg(CASE WHEN lower(btrim(w->>'word'))=normalized THEN projection ELSE w END ORDER BY ord),'[]'::jsonb)
   INTO next_words FROM jsonb_array_elements(before_words) WITH ORDINALITY a(w,ord);
  ELSE
   next_words:=before_words||jsonb_build_array(projection);
  END IF;
 END IF;
 IF jsonb_array_length(next_words)>1000 OR octet_length(next_words::text)>524288
  OR octet_length(next_groups::text)>1048576
 THEN RAISE EXCEPTION 'Vocabulary limit' USING ERRCODE='22023'; END IF;
 IF next_words IS DISTINCT FROM before_words OR next_groups IS DISTINCT FROM before_groups THEN
  UPDATE public.student_vocabulary_documents SET words=next_words,meaning_groups=next_groups,
   revision=revision+1,updated_at=now() WHERE student_id=sid RETURNING revision INTO rev;
 END IF;
 -- Source authorization remains server-side in the original scoped RPC. If it
 -- fails, the whole transaction rolls back, including the preceding document edit.
 IF p_source_kind IS NOT NULL THEN
  rev:=public.capture_secure_student_vocabulary_words(p_access_token,jsonb_build_array(projection),p_source_kind,p_source_ref,p_snapshot_id);
 END IF;
 RETURN rev;
END;$$;
REVOKE ALL ON FUNCTION public.get_secure_student_vocabulary_v2(uuid),
 public.save_secure_student_vocabulary_meanings(uuid,text,jsonb,bigint,text,uuid,uuid) FROM PUBLIC,anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
