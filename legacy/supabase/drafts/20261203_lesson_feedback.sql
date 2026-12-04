-- Draft only. Verify against a local/staging copy of the actual production schema.
BEGIN;
CREATE TABLE public.lesson_feedback (
 lesson_id bigint PRIMARY KEY REFERENCES public.lessons(id) ON DELETE CASCADE,
 teacher_id uuid NOT NULL REFERENCES auth.users(id),
 outcome text NOT NULL CHECK(outcome IN ('completed_as_planned','partially_completed','changed_lesson_plan')),
 teacher_feedback text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lesson_feedback_teacher_idx ON public.lesson_feedback(teacher_id);
ALTER TABLE public.lesson_feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lesson_feedback FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.lesson_feedback TO authenticated;
-- Shared eligibility for the teacher UI and write policies. Definer checks the
-- owning teacher and account state explicitly, including hidden live sessions. A conducted
-- non-Classroom lesson is eligible; a Classroom lesson must have a genuinely
-- completed session with an end timestamp. Never close or backfill old sessions.
CREATE FUNCTION public.get_lesson_feedback_eligible_ids(p_lesson_ids bigint[])
RETURNS bigint[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(array_agg(l.id ORDER BY l.id),ARRAY[]::bigint[])
 FROM public.lessons l
 WHERE l.id=ANY(p_lesson_ids) AND l.teacher_id=(SELECT auth.uid())
   AND l.status='conducted'
   AND public.platform_teacher_access_mode()='active'
   AND NOT EXISTS (
     SELECT 1 FROM public.live_sessions s
     WHERE s.calendar_lesson_id=l.id AND s.teacher_id=l.teacher_id
       AND (s.status IS DISTINCT FROM 'completed' OR s.ended_at IS NULL)
   );
$$;
REVOKE ALL ON FUNCTION public.get_lesson_feedback_eligible_ids(bigint[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_lesson_feedback_eligible_ids(bigint[]) TO authenticated;
CREATE POLICY lesson_feedback_read ON public.lesson_feedback FOR SELECT TO authenticated
 USING(public.platform_teacher_access_mode()<>'blocked' AND teacher_id=(SELECT auth.uid()) AND EXISTS(SELECT 1 FROM public.lessons l WHERE l.id=lesson_feedback.lesson_id AND l.teacher_id=(SELECT auth.uid())));
CREATE POLICY lesson_feedback_insert ON public.lesson_feedback FOR INSERT TO authenticated
 WITH CHECK(teacher_id=(SELECT auth.uid()) AND lesson_feedback.lesson_id=ANY(public.get_lesson_feedback_eligible_ids(ARRAY[lesson_feedback.lesson_id])));
CREATE POLICY lesson_feedback_update ON public.lesson_feedback FOR UPDATE TO authenticated
 USING(public.platform_teacher_access_mode()<>'blocked' AND teacher_id=(SELECT auth.uid()) AND EXISTS(SELECT 1 FROM public.lessons l WHERE l.id=lesson_feedback.lesson_id AND l.teacher_id=(SELECT auth.uid())))
 WITH CHECK(teacher_id=(SELECT auth.uid()) AND lesson_feedback.lesson_id=ANY(public.get_lesson_feedback_eligible_ids(ARRAY[lesson_feedback.lesson_id])));
-- Historical title fallback: immutable session snapshot or version only, never current Builder draft.
CREATE FUNCTION public.get_lesson_feedback_material_title(p_lesson_id bigint)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(nullif(m.body->>'title',''),nullif(v.body->>'title',''))
 FROM public.lessons l
 JOIN public.live_sessions s ON s.calendar_lesson_id=l.id AND s.teacher_id=l.teacher_id
 LEFT JOIN public.live_material_snapshots m ON m.session_id=s.id AND m.id=s.material_snapshot_id AND m.teacher_id=s.teacher_id
 LEFT JOIN public.teaching_lesson_versions v ON v.id=s.material_version_id AND v.teacher_id=s.teacher_id
 WHERE l.id=p_lesson_id AND l.teacher_id=auth.uid() AND public.platform_teacher_access_mode()<>'blocked' AND s.status='completed' AND s.ended_at IS NOT NULL
 ORDER BY s.updated_at DESC NULLS LAST,s.id LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_lesson_feedback_material_title(bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_lesson_feedback_material_title(bigint) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
