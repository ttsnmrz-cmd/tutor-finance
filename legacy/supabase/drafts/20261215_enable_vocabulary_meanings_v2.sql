-- Activate only after isolated acceptance, verified privileges and explicit approval.
BEGIN;
DO $$
BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid='public.student_vocabulary_documents'::regclass)
  OR has_table_privilege('anon','public.student_vocabulary_documents','SELECT,INSERT,UPDATE,DELETE')
  OR has_table_privilege('authenticated','public.student_vocabulary_documents','SELECT,INSERT,UPDATE,DELETE')
  OR has_any_column_privilege('anon','public.student_vocabulary_documents','SELECT,INSERT,UPDATE')
  OR has_any_column_privilege('authenticated','public.student_vocabulary_documents','SELECT,INSERT,UPDATE')
  OR has_function_privilege('anon','public.notebook_token_student(uuid)','EXECUTE')
  OR has_function_privilege('authenticated','public.notebook_token_student(uuid)','EXECUTE')
  OR NOT has_function_privilege('anon','public.capture_secure_student_vocabulary_words(uuid,jsonb,text,uuid,uuid)','EXECUTE')
  OR NOT has_function_privilege('authenticated','public.capture_secure_student_vocabulary_words(uuid,jsonb,text,uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Vocabulary v2 access preflight failed'; END IF;
END;$$;
GRANT EXECUTE ON FUNCTION public.get_secure_student_vocabulary_v2(uuid),
 public.save_secure_student_vocabulary_meanings(uuid,text,jsonb,bigint,text,uuid,uuid) TO anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
