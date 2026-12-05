-- #333: additive language support. Apply before enabling Polish in the client.
BEGIN;
ALTER TABLE public.teacher_appearance
  DROP CONSTRAINT teacher_appearance_language_check,
  ADD CONSTRAINT teacher_appearance_language_check CHECK (language IN ('ru','en','pl'));
ALTER TABLE public.student_appearance
  DROP CONSTRAINT student_appearance_language_check,
  ADD CONSTRAINT student_appearance_language_check CHECK (language IN ('ru','en','pl'));
NOTIFY pgrst,'reload schema';
COMMIT;
