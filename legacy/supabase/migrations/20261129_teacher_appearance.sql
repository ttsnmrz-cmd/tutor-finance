BEGIN;
CREATE TABLE public.teacher_appearance (
 teacher_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 theme text NOT NULL CHECK (theme IN ('light','dark')),
 wallpaper text NOT NULL CHECK (wallpaper IN (
  'automatic','default','lavender','dark','wallpaper-lavender-ribbons',
  'wallpaper-misty-lavender','wallpaper-blue-light','wallpaper-blue-dark'
 )),
 language text NOT NULL CHECK (language IN ('ru','en')),
 sidebar_collapsed boolean NOT NULL
);
ALTER TABLE public.teacher_appearance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teacher_appearance FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.teacher_appearance TO authenticated;
CREATE POLICY teacher_appearance_read ON public.teacher_appearance
 FOR SELECT TO authenticated USING (teacher_id = (SELECT auth.uid()));
CREATE POLICY teacher_appearance_insert ON public.teacher_appearance
 FOR INSERT TO authenticated WITH CHECK (teacher_id = (SELECT auth.uid()));
CREATE POLICY teacher_appearance_update ON public.teacher_appearance
 FOR UPDATE TO authenticated USING (teacher_id = (SELECT auth.uid()))
 WITH CHECK (teacher_id = (SELECT auth.uid()));
NOTIFY pgrst,'reload schema';
COMMIT;
