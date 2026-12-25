BEGIN;
INSERT INTO auth.users(id,email) VALUES('00000000-0000-4000-8000-000000000001','teacher@example.test');
INSERT INTO public.students(id,teacher_id) VALUES('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001');
INSERT INTO public.live_sessions VALUES('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','active');
INSERT INTO public.live_session_participants VALUES('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002');
INSERT INTO public.student_portal_access VALUES('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000004');
TRUNCATE realtime.fixture_delivery;
CREATE FUNCTION pg_temp.try_send(allowed boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    PERFORM public.send_student_realtime_event('00000000-0000-4000-8000-000000000003',
        '00000000-0000-4000-8000-000000000004','{"type":"student-position"}');
    IF NOT allowed THEN RAISE EXCEPTION 'Expected 42501 for restricted sender'; END IF;
EXCEPTION WHEN insufficient_privilege THEN
    IF allowed THEN RAISE; END IF;
END $$;
SET LOCAL ROLE anon;
SELECT pg_temp.try_send(true);
RESET ROLE;
INSERT INTO public.platform_teacher_controls(teacher_id,access_status)
VALUES ('00000000-0000-4000-8000-000000000001','blocked');
SET LOCAL ROLE anon;
SELECT pg_temp.try_send(false);
SET LOCAL ROLE authenticated;
SELECT pg_temp.try_send(false);
RESET ROLE;
UPDATE public.platform_teacher_controls SET access_status='paused' WHERE teacher_id='00000000-0000-4000-8000-000000000001';
SET LOCAL ROLE anon;
SELECT pg_temp.try_send(false);
RESET ROLE;
UPDATE public.platform_teacher_controls SET pause_until=now()-interval '1 minute' WHERE teacher_id='00000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SELECT pg_temp.try_send(true);
RESET ROLE;
UPDATE public.live_sessions SET status='completed' WHERE id='00000000-0000-4000-8000-000000000003';
SET LOCAL ROLE anon;
SELECT pg_temp.try_send(false);
RESET ROLE;
DO $$
BEGIN
 IF (SELECT count(*) FROM realtime.fixture_delivery) <> 2 OR EXISTS (
    SELECT FROM realtime.fixture_delivery WHERE NOT private OR event <> 'lesson-navigation'
       OR payload->>'senderRole' IS DISTINCT FROM 'student'
 ) THEN RAISE EXCEPTION 'Unexpected legacy delivery'; END IF;
END $$;
ROLLBACK;
