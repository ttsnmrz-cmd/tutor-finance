-- #710. Apply after vocabulary sources and meanings v2. No existing documents are rewritten.
BEGIN;
CREATE FUNCTION public.rename_secure_student_vocabulary_word(
 p_access_token uuid,p_old_word text,p_new_word text,p_expected_revision bigint
) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 sid uuid:=public.notebook_token_student(p_access_token);
 old_key text:=lower(btrim(p_old_word)); new_key text:=lower(btrim(p_new_word));
 label text:=btrim(p_new_word);
 d public.student_vocabulary_documents%ROWTYPE;
BEGIN
 IF old_key IS NULL OR new_key IS NULL OR length(old_key) NOT BETWEEN 1 AND 300
    OR length(new_key) NOT BETWEEN 1 AND 300 OR length(label)>300 OR label !~ '[^[:space:]]'
    OR p_expected_revision IS NULL OR p_expected_revision<0
 THEN RAISE EXCEPTION 'Invalid word' USING ERRCODE='22023'; END IF;
 SELECT * INTO d FROM public.student_vocabulary_documents WHERE student_id=sid FOR UPDATE;
 IF NOT FOUND OR d.revision<>p_expected_revision OR
   (SELECT count(*) FROM jsonb_array_elements(d.words) a(w) WHERE lower(btrim(w->>'word'))=old_key)<>1
 THEN RAISE EXCEPTION 'Reload vocabulary' USING ERRCODE='PT409'; END IF;
 IF old_key<>new_key THEN
  IF d.meaning_groups ? new_key OR EXISTS(
   SELECT 1 FROM jsonb_array_elements(d.words) a(w) WHERE lower(btrim(w->>'word'))=new_key)
  THEN RAISE EXCEPTION 'Duplicate word' USING ERRCODE='23505'; END IF;
  IF d.meaning_groups ? old_key THEN
   d.meaning_groups:=jsonb_set(d.meaning_groups-old_key,ARRAY[new_key],d.meaning_groups->old_key);
  END IF;
  -- Move associations before the document trigger deletes the old metadata and cascades.
  INSERT INTO public.student_vocabulary_word_metadata(student_id,word_key,added_at)
   VALUES(sid,new_key,(SELECT added_at FROM public.student_vocabulary_word_metadata
                        WHERE student_id=sid AND word_key=old_key));
  UPDATE public.student_vocabulary_word_sources SET word_key=new_key WHERE student_id=sid AND word_key=old_key;
 END IF;
 SELECT jsonb_agg(CASE WHEN lower(btrim(w->>'word'))=old_key THEN jsonb_set(w,'{word}',to_jsonb(label))
                       ELSE w END ORDER BY ord) INTO d.words
 FROM jsonb_array_elements(d.words) WITH ORDINALITY a(w,ord);
 IF octet_length(d.words::text)>524288 OR octet_length(d.meaning_groups::text)>1048576
 THEN RAISE EXCEPTION 'Vocabulary limit' USING ERRCODE='22023'; END IF;
 UPDATE public.student_vocabulary_documents SET words=d.words,meaning_groups=d.meaning_groups,
  revision=revision+1,updated_at=now() WHERE student_id=sid RETURNING revision INTO d.revision;
 RETURN d.revision;
END;$$;
REVOKE ALL ON FUNCTION public.rename_secure_student_vocabulary_word(uuid,text,text,bigint) FROM PUBLIC,anon,authenticated;
COMMIT;
