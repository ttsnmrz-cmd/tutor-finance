-- Disable the frontend flag before revoking API access. Entries and revisions stay intact.
BEGIN;
REVOKE ALL ON FUNCTION public.get_secure_student_notebook(uuid),
 public.save_secure_student_notebook_entry(uuid,date,text,bigint) FROM PUBLIC, anon, authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
