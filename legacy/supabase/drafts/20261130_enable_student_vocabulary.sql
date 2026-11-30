-- Separate activation after isolated tests and explicit approval. Rollback: revoke these grants.
BEGIN;
GRANT EXECUTE ON FUNCTION public.get_secure_student_vocabulary(uuid),public.save_secure_student_vocabulary(uuid,jsonb,bigint),public.add_secure_student_vocabulary_word(uuid,text) TO anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
