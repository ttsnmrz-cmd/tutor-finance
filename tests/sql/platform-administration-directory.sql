-- Isolated PostgreSQL fixture only; never run on production.
BEGIN;
INSERT INTO auth.users(id,email,last_sign_in_at,raw_user_meta_data) VALUES
 ('00000000-0000-4000-8000-000000000011','owner@example.test',now(),'{"full_name":"Owner"}'),
 ('00000000-0000-4000-8000-000000000012','coadmin@example.test',now(),'{"full_name":"Co-admin"}'),
 ('00000000-0000-4000-8000-000000000013','teacher@example.test',NULL,'{}');
INSERT INTO public.platform_admins(user_id) VALUES('00000000-0000-4000-8000-000000000011');
INSERT INTO public.students(teacher_id,archived) VALUES
 ('00000000-0000-4000-8000-000000000011',false),
 ('00000000-0000-4000-8000-000000000012',false),
 ('00000000-0000-4000-8000-000000000013',false),
 ('00000000-0000-4000-8000-000000000012',true);
INSERT INTO public.teaching_lesson_plans(teacher_id) VALUES
 ('00000000-0000-4000-8000-000000000011'),
 ('00000000-0000-4000-8000-000000000012'),
 ('00000000-0000-4000-8000-000000000013');
INSERT INTO storage.objects(bucket_id,name,metadata) VALUES
 ('classroom-images','00000000-0000-4000-8000-000000000011/a.png','{"size":100}'),
 ('classroom-media','00000000-0000-4000-8000-000000000012/b.mp3','{"size":200}'),
 ('classroom-media','00000000-0000-4000-8000-000000000013/c.mp3','{"size":300}'),
 ('classroom-backgrounds','background.png','{"size":400}');
SET LOCAL ROLE anon;
DO $$BEGIN
 IF has_function_privilege(current_user,'public.get_platform_admin_directory_v1()','EXECUTE') THEN RAISE EXCEPTION 'anonymous grant'; END IF;
 BEGIN PERFORM public.get_platform_admin_directory_v1(); RAISE EXCEPTION 'anonymous read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END$$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000013',true);
DO $$BEGIN
 BEGIN PERFORM public.get_platform_admin_directory_v1(); RAISE EXCEPTION 'ordinary teacher read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END$$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000011',true);
DO $$DECLARE d jsonb; BEGIN
 d:=public.get_platform_admin_directory_v1();
 IF jsonb_array_length(d->'administrators')<>1 OR (d#>>'{resources,active_students}')::int<>3 OR (d#>>'{resources,materials}')::int<>3 OR (d#>>'{resources,classroom_storage_bytes}')::int<>600 THEN RAISE EXCEPTION 'initial totals: %',d; END IF;
END$$;
RESET ROLE;
INSERT INTO public.platform_admins(user_id) VALUES('00000000-0000-4000-8000-000000000012');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000012',true);
DO $$DECLARE d jsonb; a jsonb; BEGIN
 d:=public.get_platform_admin_directory_v1();
 SELECT x INTO a FROM jsonb_array_elements(d->'administrators') x WHERE x->>'id'=auth.uid()::text;
 IF jsonb_array_length(d->'administrators')<>2 OR a IS NULL OR a->>'name'<>'Co-admin' OR a->>'email'<>'coadmin@example.test' OR a->>'admin_since' IS NULL OR a->>'last_seen_at' IS NULL OR (d#>>'{resources,active_students}')::int<>3 OR (d#>>'{resources,materials}')::int<>3 OR (d#>>'{resources,classroom_storage_bytes}')::int<>600 THEN RAISE EXCEPTION 'promotion changed totals or directory incomplete: %',d; END IF;
 IF (public.get_platform_admin_dashboard_v2()->>'total_teachers')::int<>1 THEN RAISE EXCEPTION 'teacher exclusion lost'; END IF;
 IF a ? 'encrypted_password' OR a ? 'raw_user_meta_data' THEN RAISE EXCEPTION 'private auth metadata exposed'; END IF;
 BEGIN PERFORM public.platform_admin_update_teacher('00000000-0000-4000-8000-000000000011','blocked',NULL,'test','free',10,NULL,NULL,''); RAISE EXCEPTION 'admin protection lost'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END$$;
RESET ROLE;
INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('classroom-media','unknown.mp3','{}');
SET LOCAL ROLE authenticated;
DO $$DECLARE d jsonb; BEGIN
 d:=public.get_platform_admin_directory_v1();
 IF d#>'{resources,classroom_storage_bytes}' IS DISTINCT FROM 'null'::jsonb OR (d#>>'{resources,classroom_unknown_files}')::int<>1 THEN RAISE EXCEPTION 'unknown sizes misreported'; END IF;
END$$;
RESET ROLE;
DELETE FROM public.platform_admins WHERE user_id='00000000-0000-4000-8000-000000000012';
SET LOCAL ROLE authenticated;
DO $$BEGIN
 BEGIN PERFORM public.get_platform_admin_directory_v1(); RAISE EXCEPTION 'revoked administrator read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END$$;
RESET ROLE;
ROLLBACK;
