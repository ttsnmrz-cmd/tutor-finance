-- Non-destructive rollback: leave enriched data and projection guard intact.
BEGIN;
REVOKE ALL ON FUNCTION public.get_secure_student_vocabulary_v2(uuid),
 public.save_secure_student_vocabulary_meanings(uuid,text,jsonb,bigint,text,uuid,uuid) FROM PUBLIC,anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
