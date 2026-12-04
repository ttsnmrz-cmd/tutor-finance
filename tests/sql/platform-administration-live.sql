-- SQL contracts only. Actual WebSockets and Storage use the isolated Supabase matrix.
BEGIN;
INSERT INTO auth.users(id,email) VALUES('00000000-0000-4000-8000-000000000001','teacher@example.test');
INSERT INTO public.students(id,teacher_id) VALUES('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001');
INSERT INTO public.live_sessions VALUES('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','active');
INSERT INTO public.live_session_participants VALUES('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002');
INSERT INTO public.student_portal_access VALUES('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000004');
INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('classroom-images','00000000-0000-4000-8000-000000000001/img.png','{}');
INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('classroom-media','00000000-0000-4000-8000-000000000001/sample.mp3','{}');
GRANT SELECT ON storage.objects TO anon;
CREATE POLICY fixture_legacy_media_read ON storage.objects FOR SELECT TO anon USING(bucket_id='classroom-media');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
SELECT set_config('fixture.storage_operation','object.sign_many',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM storage.objects) THEN RAISE EXCEPTION 'Batch signing was not blocked'; END IF;
 PERFORM set_config('fixture.storage_operation','object.get_authenticated',true);
 IF NOT EXISTS(SELECT 1 FROM storage.objects) THEN RAISE EXCEPTION 'Authenticated download lost'; END IF;
END $$;
SELECT public.platform_live_topic('00000000-0000-4000-8000-000000000003');
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.role','anon',true);
SELECT set_config('request.jwt.claim.sub','',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM storage.objects) THEN RAISE EXCEPTION 'Legacy policy allowed direct anonymous media access'; END IF;
END $$;
SELECT public.platform_live_dispatch(
 '00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','lesson-navigation','{"type":"live-answer","key":"exercise","value":"synthetic"}'
);
RESET ROLE;
DO $$ DECLARE d realtime.fixture_delivery%ROWTYPE; BEGIN
 SELECT * INTO STRICT d FROM realtime.fixture_delivery;
 IF NOT d.private OR NOT (d.payload ? 'event_id') OR (d.payload - 'event_id')<>'{}'::jsonb THEN
  RAISE EXCEPTION 'Broadcast contained protected fields';
 END IF;
 PERFORM set_config('fixture.event_id',d.payload->>'event_id',true);
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ BEGIN
 IF public.platform_live_receive('00000000-0000-4000-8000-000000000003',NULL,'lesson-navigation',current_setting('fixture.event_id')::uuid)->>'value' IS DISTINCT FROM 'synthetic' THEN
  RAISE EXCEPTION 'Active teacher could not retrieve assigned event';
 END IF;
END $$;
RESET ROLE;
INSERT INTO public.platform_teacher_controls(teacher_id,access_status) VALUES('00000000-0000-4000-8000-000000000001','blocked');
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN
  PERFORM public.platform_live_receive('00000000-0000-4000-8000-000000000003',NULL,'lesson-navigation',current_setting('fixture.event_id')::uuid);
  RAISE EXCEPTION 'Blocked teacher retrieved an existing event';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
ROLLBACK;
