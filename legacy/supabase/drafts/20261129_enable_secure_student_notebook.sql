-- Phase 2: run only after the staging acceptance checks and explicit approval.
-- Rollback: revoke these two grants and leave the feature flag disabled.
BEGIN;
DO $$
BEGIN
 IF NOT EXISTS (
  SELECT 1 FROM pg_catalog.pg_class
  WHERE oid='public.student_notebook_entries'::regclass AND relrowsecurity
 ) THEN
  RAISE EXCEPTION 'Notebook table RLS is disabled';
 END IF;
 IF EXISTS (
  SELECT 1 FROM unnest(ARRAY['anon','authenticated']) AS client(role_name)
  WHERE has_table_privilege(role_name,'public.student_notebook_entries','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
     OR has_any_column_privilege(role_name,'public.student_notebook_entries','SELECT,INSERT,UPDATE,REFERENCES')
     OR has_function_privilege(role_name,'public.get_student_notebook(uuid)','EXECUTE')
     OR has_function_privilege(role_name,'public.save_student_notebook_entry(uuid,date,text,bigint)','EXECUTE')
     OR has_function_privilege(role_name,'public.notebook_token_student(uuid)','EXECUTE')
 ) THEN
  RAISE EXCEPTION 'Direct access to notebook data is still available';
 END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.get_secure_student_notebook(uuid),
 public.save_secure_student_notebook_entry(uuid,date,text,bigint) TO anon, authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
