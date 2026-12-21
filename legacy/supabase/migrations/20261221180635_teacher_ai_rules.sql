BEGIN;

CREATE TABLE public.teacher_ai_rules (
  teacher_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  rules text NOT NULL
);

ALTER TABLE public.teacher_ai_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teacher_ai_rules FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.teacher_ai_rules TO authenticated;

CREATE POLICY teacher_ai_rules_read ON public.teacher_ai_rules
  FOR SELECT TO authenticated
  USING (teacher_id = (SELECT auth.uid())
    AND (SELECT public.platform_teacher_access_mode()) IN ('active', 'paused'));

CREATE POLICY teacher_ai_rules_insert ON public.teacher_ai_rules
  FOR INSERT TO authenticated
  WITH CHECK (teacher_id = (SELECT auth.uid())
    AND (SELECT public.platform_teacher_access_mode()) = 'active');

CREATE POLICY teacher_ai_rules_update ON public.teacher_ai_rules
  FOR UPDATE TO authenticated
  USING (teacher_id = (SELECT auth.uid())
    AND (SELECT public.platform_teacher_access_mode()) = 'active')
  WITH CHECK (teacher_id = (SELECT auth.uid())
    AND (SELECT public.platform_teacher_access_mode()) = 'active');

NOTIFY pgrst, 'reload schema';
COMMIT;
