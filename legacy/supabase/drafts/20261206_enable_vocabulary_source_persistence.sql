-- Explicit activation only AFTER staging and production schema preflight.
BEGIN;
GRANT EXECUTE ON FUNCTION public.get_secure_student_vocabulary_groups(uuid),public.capture_secure_student_vocabulary_words(uuid,jsonb,text,uuid,uuid) TO anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
