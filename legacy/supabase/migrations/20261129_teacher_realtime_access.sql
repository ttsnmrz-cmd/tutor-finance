-- Applied in production on 2026-11-29.
BEGIN;
CREATE OR REPLACE FUNCTION public.can_access_teacher_realtime(p_topic text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
 SELECT EXISTS (SELECT 1 FROM public.live_sessions ls WHERE ls.teacher_id = auth.uid() AND ls.status = 'active' AND p_topic = 'classroom-private:' || ls.id::text);
$$;
REVOKE ALL ON FUNCTION public.can_access_teacher_realtime(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_teacher_realtime(text) TO authenticated;
COMMIT;
