-- Phase 2: run only after the staging acceptance checks and explicit approval.
-- Rollback: revoke these two grants and leave the feature flag disabled.
BEGIN;
GRANT EXECUTE ON FUNCTION public.get_secure_student_notebook(uuid),
 public.save_secure_student_notebook_entry(uuid,date,text,bigint) TO anon, authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
