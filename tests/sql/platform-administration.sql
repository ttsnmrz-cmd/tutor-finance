-- Run on the isolated fixture only, after 008 and the administration draft.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at,last_sign_in_at,raw_user_meta_data) VALUES
 ('00000000-0000-4000-8000-000000000001','owner@example.test',now(),now(),'{}'),
 ('00000000-0000-4000-8000-000000000002','teacher@example.test',now(),now(),'{"full_name":"Teacher"}'),
 ('00000000-0000-4000-8000-000000000003','other@example.test',NULL,NULL,'{}');
INSERT INTO public.platform_admins(user_id) VALUES('00000000-0000-4000-8000-000000000001');
INSERT INTO public.students(teacher_id,archived) VALUES('00000000-0000-4000-8000-000000000002',false),('00000000-0000-4000-8000-000000000002',true);
INSERT INTO public.lessons(teacher_id,status) VALUES('00000000-0000-4000-8000-000000000002','conducted');
INSERT INTO public.teaching_lesson_plans(teacher_id,body) VALUES('00000000-0000-4000-8000-000000000002','{"title":"Test"}');
INSERT INTO public.homework_assignments(teacher_id) VALUES('00000000-0000-4000-8000-000000000002');
INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('classroom-images','00000000-0000-4000-8000-000000000002/a.png','{"size":1024}'),('classroom-media','00000000-0000-4000-8000-000000000002/b.mp3','{"size":2048}');
INSERT INTO realtime.messages(teacher_id) VALUES('00000000-0000-4000-8000-000000000002');

SET LOCAL ROLE anon;
DO $$BEGIN
 BEGIN PERFORM public.get_platform_admin_dashboard_v2(); RAISE EXCEPTION 'anonymous administration permitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END$$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
DO $$BEGIN
 IF public.platform_admin_is_admin() THEN RAISE EXCEPTION 'non-admin treated as admin';END IF;
 BEGIN PERFORM public.get_platform_admin_dashboard_v2(); RAISE EXCEPTION 'non-admin dashboard permitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.platform_admin_update_teacher(auth.uid(),'blocked',NULL,'test','free',10,NULL,NULL,''); RAISE EXCEPTION 'non-admin mutation permitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM count(*) FROM public.platform_teacher_controls; RAISE EXCEPTION 'private controls exposed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END$$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$
DECLARE result jsonb; teacher jsonb;
BEGIN
 IF NOT public.platform_admin_is_admin() THEN RAISE EXCEPTION 'admin not recognized';END IF;
 result:=public.get_platform_admin_dashboard_v2();
 SELECT x INTO teacher FROM jsonb_array_elements(result->'teachers') x WHERE x->>'id'='00000000-0000-4000-8000-000000000002';
 IF (result->>'total_teachers')::int<>2 OR (teacher->>'students_count')::int<>1 OR (teacher->>'archived_students_count')::int<>1 OR (teacher->>'materials_count')::int<>1 OR (teacher->>'storage_bytes')::int<>3072 OR (teacher->>'conducted_lessons_count')::int<>1 OR (teacher->>'homework_count')::int<>1 OR teacher->>'name'<>'Teacher' THEN RAISE EXCEPTION 'incorrect admin aggregates: %',teacher; END IF;
 BEGIN PERFORM public.platform_admin_update_teacher(auth.uid(),'blocked',NULL,'test','free',10,NULL,NULL,'');RAISE EXCEPTION 'self-block permitted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END$$;
SELECT public.platform_admin_update_teacher('00000000-0000-4000-8000-000000000002','paused',NULL,'test pause','beta',1,1,2048,'private');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
DO $$BEGIN
 IF public.get_platform_access_state()->>'access_status'<>'paused' THEN RAISE EXCEPTION 'pause not applied';END IF;
 PERFORM set_config('request.method','GET',true);PERFORM set_config('request.path','/students',true);PERFORM public.platform_guard_data_api();
 IF (SELECT count(*) FROM public.students)<>2 THEN RAISE EXCEPTION 'paused read denied';END IF;
 PERFORM set_config('request.method','POST',true);
 BEGIN PERFORM public.platform_guard_data_api();RAISE EXCEPTION 'paused API write permitted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('request.path','/rpc/save_teaching_plan',true);
 BEGIN PERFORM public.platform_guard_data_api();RAISE EXCEPTION 'paused RPC write permitted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('request.path','/rpc/get_platform_access_state',true);PERFORM public.platform_guard_data_api();
 UPDATE public.students SET archived=true WHERE archived=false;
 IF FOUND THEN RAISE EXCEPTION 'paused update permitted by RLS';END IF;
 BEGIN INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('classroom-images',auth.uid()::text||'/new.png','{"size":1}');RAISE EXCEPTION 'paused storage write permitted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN INSERT INTO realtime.messages(teacher_id) VALUES(auth.uid());RAISE EXCEPTION 'paused realtime write permitted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END$$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
SELECT public.platform_admin_update_teacher('00000000-0000-4000-8000-000000000002','blocked',NULL,'test block','beta',1,1,2048,'private');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
DO $$BEGIN
 IF public.platform_teacher_access_mode()<>'blocked' THEN RAISE EXCEPTION 'block not applied';END IF;
 PERFORM set_config('request.method','GET',true);PERFORM set_config('request.path','/students',true);
 BEGIN PERFORM public.platform_guard_data_api();RAISE EXCEPTION 'blocked API read permitted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF (SELECT count(*) FROM public.students)<>0 OR (SELECT count(*) FROM storage.objects)<>0 OR (SELECT count(*) FROM realtime.messages)<>0 THEN RAISE EXCEPTION 'blocked RLS read permitted';END IF;
END$$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
SELECT public.platform_admin_update_teacher('00000000-0000-4000-8000-000000000002','active',NULL,'restore','beta',1,1,2048,'private');
DO $$BEGIN IF jsonb_array_length(public.platform_admin_teacher_history('00000000-0000-4000-8000-000000000002'))<>3 THEN RAISE EXCEPTION 'missing audit actions';END IF;END$$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
DO $$BEGIN
 IF public.platform_teacher_access_mode()<>'active' OR (SELECT count(*) FROM public.students)<>2 OR (SELECT count(*) FROM storage.objects)<>2 THEN RAISE EXCEPTION 'restoration lost data';END IF;
 BEGIN INSERT INTO public.students(teacher_id) VALUES(auth.uid());RAISE EXCEPTION 'student limit ignored';EXCEPTION WHEN check_violation THEN NULL;END;
 BEGIN INSERT INTO public.teaching_lesson_plans(teacher_id) VALUES(auth.uid());RAISE EXCEPTION 'material limit ignored';EXCEPTION WHEN check_violation THEN NULL;END;
END$$;
RESET ROLE;
UPDATE public.platform_teacher_controls SET access_status='paused',pause_until=now()-interval '1 minute' WHERE teacher_id='00000000-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
DO $$BEGIN IF public.platform_teacher_access_mode()<>'active' THEN RAISE EXCEPTION 'expired pause did not restore access';END IF;END$$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
DECLARE admin uuid:='00000000-0000-4000-8000-000000000001'; attempt uuid; next_attempt uuid;
BEGIN
 IF public.platform_reserve_teacher_invite(admin,' TEACHER@example.test ')->>'status'<>'account_exists' THEN
  RAISE EXCEPTION 'Existing Auth account was not rejected';
 END IF;
 attempt:=(public.platform_reserve_teacher_invite(admin,' New@example.test ')->>'attempt_id')::uuid;
 IF attempt IS NULL OR public.platform_reserve_teacher_invite(admin,'new@example.test')->>'status'<>'reserved_or_sent' THEN
  RAISE EXCEPTION 'Equivalent emails did not share the pending reservation';
 END IF;
 IF public.platform_finish_teacher_invite(attempt,NULL,true)<>'retryable' THEN
  RAISE EXCEPTION 'A confirmed SMTP failure did not allow retry';
 END IF;
 next_attempt:=(public.platform_reserve_teacher_invite(admin,'new@example.test')->>'attempt_id')::uuid;
 IF next_attempt IS NULL OR next_attempt=attempt THEN
  RAISE EXCEPTION 'Retry did not claim a new reservation';
 END IF;
 BEGIN
  PERFORM public.platform_finish_teacher_invite(attempt,NULL,true);
  RAISE EXCEPTION 'An old attempt overrode the new reservation';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;
 END;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF has_function_privilege(current_user,'public.platform_reserve_teacher_invite(uuid,text)','EXECUTE') OR
    has_function_privilege(current_user,'public.platform_finish_teacher_invite(uuid,uuid,boolean)','EXECUTE') THEN
   RAISE EXCEPTION 'An authenticated user can call a privileged invitation RPC';
 END IF;
END $$;
RESET ROLE;
ROLLBACK;
