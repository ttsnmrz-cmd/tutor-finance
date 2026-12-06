-- #99 server persistence, Phase 2 draft. NOT applied automatically.
-- Preserve legacy RPC signatures and word JSON. Existing words have unknown dates.
BEGIN;
CREATE TABLE public.student_vocabulary_word_metadata(
 student_id uuid NOT NULL REFERENCES public.student_vocabulary_documents(student_id) ON DELETE CASCADE,
 word_key text NOT NULL,
 added_at timestamptz,
 PRIMARY KEY(student_id,word_key)
);
CREATE TABLE public.student_vocabulary_word_sources(
 student_id uuid NOT NULL,
 word_key text NOT NULL,
 source_key text NOT NULL,
 source_kind text NOT NULL CHECK(source_kind IN ('lesson','homework')),
 source_ref uuid NOT NULL,
 snapshot_id uuid,
 title text NOT NULL,
 source_date date,
 PRIMARY KEY(student_id,word_key,source_key),
 FOREIGN KEY(student_id,word_key) REFERENCES public.student_vocabulary_word_metadata(student_id,word_key) ON DELETE CASCADE,
 CHECK((source_kind='lesson')=(snapshot_id IS NOT NULL))
);
ALTER TABLE public.student_vocabulary_word_metadata ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_vocabulary_word_sources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_vocabulary_word_metadata,public.student_vocabulary_word_sources FROM PUBLIC,anon,authenticated;

-- The existing document row lock serializes ALL writers, including old clients.
-- Never use document updated_at to invent a per-word historical timestamp.
CREATE FUNCTION public.sync_student_vocabulary_word_metadata()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old_words jsonb:='[]'::jsonb;
BEGIN
 IF TG_OP='UPDATE' THEN old_words:=OLD.words; END IF;
 DELETE FROM public.student_vocabulary_word_metadata m
 WHERE m.student_id=NEW.student_id AND NOT EXISTS(
  SELECT 1 FROM jsonb_array_elements(NEW.words) a(w) WHERE lower(btrim(w->>'word'))=m.word_key);
 INSERT INTO public.student_vocabulary_word_metadata(student_id,word_key,added_at)
 SELECT NEW.student_id,lower(btrim(w->>'word')),
 CASE WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(old_words) b(previous)
  WHERE lower(btrim(previous->>'word'))=lower(btrim(w->>'word'))) THEN NULL ELSE clock_timestamp() END
 FROM jsonb_array_elements(NEW.words) a(w)
 ON CONFLICT(student_id,word_key) DO NOTHING;
 RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION public.sync_student_vocabulary_word_metadata() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER student_vocabulary_sync_word_metadata
 AFTER INSERT OR UPDATE OF words ON public.student_vocabulary_documents
 FOR EACH ROW EXECUTE FUNCTION public.sync_student_vocabulary_word_metadata();

-- A private read endpoint avoids breaking old clients and avoids extra metadata
-- inside p_words, which the existing save RPC deliberately rejects.
CREATE FUNCTION public.get_secure_student_vocabulary_groups(p_access_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sid uuid:=public.notebook_token_student(p_access_token); result jsonb;
BEGIN
 SELECT jsonb_build_object('revision',d.revision,'words',d.words,'metadata',
  coalesce((SELECT jsonb_object_agg(w->>'word',jsonb_build_object('addedAt',m.added_at,'sources',
   coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.source_key,'title',r.title,'date',r.source_date) ORDER BY r.source_key)
    FROM public.student_vocabulary_word_sources r
    WHERE r.student_id=sid AND r.word_key=lower(btrim(w->>'word'))
      AND CASE WHEN r.source_kind='lesson' THEN
       public.access_snapshot_progress(r.source_ref,r.snapshot_id,sid,p_access_token,false)
      ELSE EXISTS(SELECT 1 FROM public.homework_assignments h JOIN public.students st
       ON st.id=h.student_id AND st.teacher_id=h.teacher_id
       WHERE h.id=r.source_ref AND st.id=sid AND NOT st.archived) END
   ),'[]'::jsonb)))
  FROM jsonb_array_elements(d.words) a(w)
  LEFT JOIN public.student_vocabulary_word_metadata m ON m.student_id=sid AND m.word_key=lower(btrim(w->>'word'))
  ),'{}'::jsonb)) INTO result
 FROM public.student_vocabulary_documents d WHERE d.student_id=sid;
 RETURN coalesce(result,jsonb_build_object('revision',0,'words','[]'::jsonb,'metadata','{}'::jsonb));
END;$$;

-- Capture/import is atomic: client supplies only the source identity; title/date,
-- student and authorization are resolved on the server. It never replaces a
-- nonempty personal transcription/translation and is idempotent on retry.
CREATE FUNCTION public.capture_secure_student_vocabulary_words(
 p_access_token uuid,p_words jsonb,p_source_kind text,p_source_ref uuid,p_snapshot_id uuid DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sid uuid:=public.notebook_token_student(p_access_token); v_source_title text; v_source_date date;
 v_source_key text; current_words jsonb; next_words jsonb; rev bigint; linked bigint;
BEGIN
 IF p_words IS NULL OR jsonb_typeof(p_words)<>'array' OR octet_length(p_words::text)>524288 THEN
  RAISE EXCEPTION 'Invalid vocabulary' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(p_words) NOT BETWEEN 1 AND 1000 OR EXISTS(
  SELECT 1 FROM jsonb_array_elements(p_words) a(w)
  WHERE jsonb_typeof(w)<>'object' OR jsonb_typeof(w->'word') IS DISTINCT FROM 'string'
   OR jsonb_typeof(w->'ipa') IS DISTINCT FROM 'string' OR jsonb_typeof(w->'translation') IS DISTINCT FROM 'string'
   OR length(btrim(w->>'word')) NOT BETWEEN 1 AND 300 OR length(w->>'ipa')>500 OR length(w->>'translation')>500
   OR (w-'word'-'ipa'-'translation')<>'{}'::jsonb
 ) OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_words) a(w) GROUP BY lower(btrim(w->>'word')) HAVING count(*)>1)
 THEN RAISE EXCEPTION 'Invalid vocabulary words' USING ERRCODE='22023'; END IF;
 IF p_source_kind='lesson' AND p_snapshot_id IS NOT NULL AND p_source_ref IS NOT NULL THEN
  IF NOT coalesce(public.access_snapshot_progress(p_source_ref,p_snapshot_id,sid,p_access_token,false),false) THEN
   RAISE EXCEPTION 'Vocabulary source unavailable' USING ERRCODE='42501'; END IF;
  SELECT 'lesson:'||s.calendar_lesson_id::text,coalesce(nullif(btrim(m.body->>'title'),''),'Lesson'),
   coalesce(l.date::date,(s.started_at AT TIME ZONE coalesce(t.name,'UTC'))::date)
   INTO v_source_key,v_source_title,v_source_date
  FROM public.live_sessions s JOIN public.live_material_snapshots m ON m.session_id=s.id AND m.id=p_snapshot_id AND m.teacher_id=s.teacher_id
  JOIN public.students st ON st.id=sid AND st.teacher_id=s.teacher_id
  JOIN public.lessons l ON l.id=s.calendar_lesson_id AND l.teacher_id=s.teacher_id
  LEFT JOIN pg_catalog.pg_timezone_names t ON t.name=l.timezone
  WHERE s.id=p_source_ref AND s.started_at IS NOT NULL AND s.status IN ('active','completed');
 ELSIF p_source_kind='homework' AND p_snapshot_id IS NULL AND p_source_ref IS NOT NULL THEN
  SELECT 'homework:'||h.id::text,coalesce(nullif(btrim(h.title),''),'Homework'),
   (h.assigned_at AT TIME ZONE 'UTC')::date
   INTO v_source_key,v_source_title,v_source_date
  FROM public.homework_assignments h JOIN public.students st ON st.id=h.student_id AND st.teacher_id=h.teacher_id
  WHERE h.id=p_source_ref AND st.id=sid AND NOT st.archived FOR SHARE OF h;
 ELSE
  RAISE EXCEPTION 'Vocabulary source unavailable' USING ERRCODE='42501';
 END IF;
 IF v_source_key IS NULL THEN RAISE EXCEPTION 'Vocabulary source unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO public.student_vocabulary_documents(student_id) VALUES(sid) ON CONFLICT DO NOTHING;
 SELECT d.words,d.revision INTO current_words,rev FROM public.student_vocabulary_documents d WHERE d.student_id=sid FOR UPDATE;
 WITH existing AS (
  SELECT w,ord,lower(btrim(w->>'word')) k FROM jsonb_array_elements(current_words) WITH ORDINALITY a(w,ord)
 ), incoming AS (
  SELECT w,ord,lower(btrim(w->>'word')) k FROM jsonb_array_elements(p_words) WITH ORDINALITY a(w,ord)
 ), merged AS (
  SELECT jsonb_build_object('word',e.w->>'word','ipa',CASE WHEN btrim(e.w->>'ipa')<>'' THEN e.w->>'ipa' ELSE coalesce(i.w->>'ipa','') END,
    'translation',CASE WHEN btrim(e.w->>'translation')<>'' THEN e.w->>'translation' ELSE coalesce(i.w->>'translation','') END) w,e.ord,0 bucket
  FROM existing e LEFT JOIN incoming i USING(k)
  UNION ALL
  SELECT jsonb_build_object('word',btrim(i.w->>'word'),'ipa',i.w->>'ipa','translation',i.w->>'translation'),i.ord,1
  FROM incoming i LEFT JOIN existing e USING(k) WHERE e.k IS NULL
 ) SELECT coalesce(jsonb_agg(w ORDER BY bucket,ord),'[]'::jsonb) INTO next_words FROM merged;
 IF next_words IS DISTINCT FROM current_words THEN
  rev:=public.save_secure_student_vocabulary(p_access_token,next_words,rev);
 END IF;
 -- Legacy duplicate captured without a document change: retain unknown added_at.
 INSERT INTO public.student_vocabulary_word_metadata(student_id,word_key,added_at)
 SELECT sid,lower(btrim(w->>'word')),NULL FROM jsonb_array_elements(p_words) a(w)
 ON CONFLICT(student_id,word_key) DO NOTHING;
 INSERT INTO public.student_vocabulary_word_sources(student_id,word_key,source_key,source_kind,source_ref,snapshot_id,title,source_date)
 SELECT sid,lower(btrim(w->>'word')),v_source_key,p_source_kind,p_source_ref,p_snapshot_id,left(v_source_title,500),v_source_date
 FROM jsonb_array_elements(p_words) a(w)
 ON CONFLICT(student_id,word_key,source_key) DO NOTHING;
 GET DIAGNOSTICS linked=ROW_COUNT;
 IF linked>0 AND next_words IS NOT DISTINCT FROM current_words THEN
  UPDATE public.student_vocabulary_documents SET revision=revision+1,updated_at=now() WHERE student_id=sid RETURNING revision INTO rev;
 END IF;
 RETURN rev;
END;$$;
REVOKE ALL ON FUNCTION public.get_secure_student_vocabulary_groups(uuid),public.capture_secure_student_vocabulary_words(uuid,jsonb,text,uuid,uuid) FROM PUBLIC,anon,authenticated;
-- Separate activation after isolated DB tests and production schema preflight.
NOTIFY pgrst,'reload schema';
COMMIT;
