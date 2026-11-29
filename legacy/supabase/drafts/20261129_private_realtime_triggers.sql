-- Verified production trigger definitions. Draft; requires corresponding functions.
BEGIN;
DROP TRIGGER IF EXISTS pp_revoke_inactive_student_realtime ON public.students;
CREATE TRIGGER pp_revoke_inactive_student_realtime AFTER UPDATE OF archived, teacher_id ON public.students FOR EACH ROW EXECUTE FUNCTION public.revoke_inactive_student_realtime();
DROP TRIGGER IF EXISTS pp_revoke_student_realtime_channels ON public.student_portal_access;
CREATE TRIGGER pp_revoke_student_realtime_channels AFTER DELETE OR UPDATE ON public.student_portal_access FOR EACH ROW EXECUTE FUNCTION public.revoke_student_realtime_channels();
DROP TRIGGER IF EXISTS pp_revoke_inactive_session_realtime ON public.live_sessions;
CREATE TRIGGER pp_revoke_inactive_session_realtime AFTER UPDATE OF status, teacher_id ON public.live_sessions FOR EACH ROW EXECUTE FUNCTION public.revoke_inactive_session_realtime();
COMMIT;
