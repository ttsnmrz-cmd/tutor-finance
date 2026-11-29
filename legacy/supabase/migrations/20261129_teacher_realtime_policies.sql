BEGIN;
CREATE POLICY pp_teacher_realtime_receive ON realtime.messages FOR SELECT TO authenticated USING (extension = 'broadcast' AND public.can_access_teacher_realtime(realtime.topic()));
CREATE POLICY pp_teacher_realtime_send ON realtime.messages FOR INSERT TO authenticated WITH CHECK (extension = 'broadcast' AND public.can_access_teacher_realtime(realtime.topic()));
COMMIT;
