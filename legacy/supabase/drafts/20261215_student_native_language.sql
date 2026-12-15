-- Draft: apply to isolated V1 candidate only before loading this teacher shell.
BEGIN;
ALTER TABLE public.students ADD COLUMN native_language text;
ALTER TABLE public.students ADD CONSTRAINT students_native_language_supported CHECK (native_language IS NULL OR native_language IN ('ru','pl','en'));
-- Existing ownership policies and table privileges remain unchanged.
-- No language inferred from interface or nationality, no backfill.
CREATE OR REPLACE FUNCTION public.get_secure_student_vocabulary_v2(p_access_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sid uuid:=public.notebook_token_student(p_access_token); result jsonb; lang text;
BEGIN
 SELECT s.native_language INTO lang FROM public.students s WHERE s.id=sid;
 SELECT jsonb_build_object('words',d.words,'meaningGroups',d.meaning_groups,'revision',d.revision)
 INTO result FROM public.student_vocabulary_documents d WHERE d.student_id=sid;
 RETURN coalesce(result,jsonb_build_object('words','[]'::jsonb,'meaningGroups','{}'::jsonb,'revision',0))||jsonb_build_object('nativeLanguage',lang);
END;$$;
-- CREATE OR REPLACE retains the previously verified EXECUTE grants.
NOTIFY pgrst,'reload schema';
COMMIT;
