BEGIN;
DO $$
BEGIN
 IF NOT has_function_privilege('anon','public.save_secure_student_vocabulary_meanings(uuid,text,jsonb,bigint,text,uuid,uuid)','EXECUTE')
 OR NOT has_function_privilege('authenticated','public.save_secure_student_vocabulary_meanings(uuid,text,jsonb,bigint,text,uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Vocabulary v2 must be enabled first'; END IF;
END;$$;
GRANT EXECUTE ON FUNCTION public.rename_secure_student_vocabulary_word(uuid,text,text,bigint) TO anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
