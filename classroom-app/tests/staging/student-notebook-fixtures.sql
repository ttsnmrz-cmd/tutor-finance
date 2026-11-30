-- Only for the disposable schema-only restore. Every identity and token below is synthetic.
BEGIN;
DO $$
BEGIN
 IF current_setting('cron.launch_active_jobs',true) IS DISTINCT FROM 'off'
 OR EXISTS (SELECT 1 FROM public.students)
 OR EXISTS (SELECT 1 FROM auth.users) THEN
   RAISE EXCEPTION 'Requires an empty, isolated staging database with Cron disabled';
 END IF;
END;
$$;

INSERT INTO auth.users(id,email,role,aud)
VALUES ('60000000-0000-4000-8000-000000000001','teacher@example.invalid','authenticated','authenticated');
INSERT INTO public.students(id,teacher_id,name,timezone)
VALUES ('60000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000001','Synthetic A','UTC'),
       ('60000000-0000-4000-8000-000000000003','60000000-0000-4000-8000-000000000001','Synthetic B','UTC');
INSERT INTO public.student_portal_access(student_id,teacher_id,access_token)
VALUES ('60000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000004'),
       ('60000000-0000-4000-8000-000000000003','60000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000005');

INSERT INTO public.teaching_lesson_plans(id,teacher_id,body)
VALUES ('60000000-0000-4000-8000-000000000006','60000000-0000-4000-8000-000000000001',
 '{"schemaVersion":1,"title":"Synthetic lesson","duration":60,"framework":"PPP","stages":[{"id":"s","name":"Practice","homework":false}],"objectives":[],"blocks":[{"id":"b","stage":"s","type":"text","title":"Synthetic exercise","instructions":"","content":"A synthetic activity.","items":[],"objectives":[],"scope":"lesson","role":"practice","minutes":5}]}');
INSERT INTO public.lessons(id,teacher_id,student_id,student,date,time,timezone,status,duration,price)
OVERRIDING SYSTEM VALUE
VALUES (6058,'60000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000002','Synthetic A',
 (now() AT TIME ZONE 'UTC')::date,(now() AT TIME ZONE 'UTC')::time,'UTC','pending',60,0);
INSERT INTO public.live_sessions(id,calendar_lesson_id,teacher_id,material_plan_id,status,started_at)
VALUES ('60000000-0000-4000-8000-000000000007',6058,'60000000-0000-4000-8000-000000000001',
 '60000000-0000-4000-8000-000000000006','active',now());
INSERT INTO public.live_session_participants(session_id,student_id)
VALUES ('60000000-0000-4000-8000-000000000007','60000000-0000-4000-8000-000000000002');
INSERT INTO public.homework_assignments(id,teacher_id,student_id,material_plan_id,section_id,title,material_snapshot)
SELECT '60000000-0000-4000-8000-000000000008',teacher_id,'60000000-0000-4000-8000-000000000002',id,
 '60000000-0000-4000-8000-000000000009','Synthetic homework',body
FROM public.teaching_lesson_plans WHERE id='60000000-0000-4000-8000-000000000006';

-- The 26 November archive predates these token adapters. These staging-only wrappers
-- delegate surrounding screen reads to the archived app functions. The notebook itself
-- uses the release RPCs and grants verbatim.
CREATE FUNCTION public.pp_stage_student(p_access_token uuid) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT s.id FROM public.students s JOIN public.student_portal_access a
 ON a.student_id=s.id AND a.teacher_id=s.teacher_id
 WHERE a.access_token=p_access_token AND NOT s.archived
$$;
REVOKE ALL ON FUNCTION public.pp_stage_student(uuid) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.get_secure_student_cabinet(p_access_token uuid) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT public.get_public_student_cabinet(public.pp_stage_student(p_access_token))
$$;
CREATE FUNCTION public.get_secure_student_live_status(p_access_token uuid) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT to_jsonb(public.get_public_student_live_status(public.pp_stage_student(p_access_token)))
$$;
CREATE FUNCTION public.get_secure_student_lesson_material(p_access_token uuid,p_calendar_lesson_id bigint) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT public.get_public_student_lesson_material(public.pp_stage_student(p_access_token),p_calendar_lesson_id)
$$;
CREATE FUNCTION public.get_secure_calendar_notes(p_access_token uuid,p_calendar_lesson_id bigint) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT public.get_public_calendar_notes(public.pp_stage_student(p_access_token),p_calendar_lesson_id)
$$;
CREATE FUNCTION public.get_secure_student_homework(p_access_token uuid) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT public.get_public_student_homework(public.pp_stage_student(p_access_token))
$$;
CREATE FUNCTION public.get_secure_student_homework_material(p_access_token uuid,p_assignment_id uuid) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT public.get_public_student_homework_material(public.pp_stage_student(p_access_token),p_assignment_id)
$$;
CREATE FUNCTION public.get_secure_student_appearance(p_access_token uuid) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('theme',case when public.pp_stage_student(p_access_token)='60000000-0000-4000-8000-000000000003' then 'dark' else 'light' end,
 'language',case when public.pp_stage_student(p_access_token)='60000000-0000-4000-8000-000000000003' then 'ru' else 'en' end,'wallpaper','default')
 WHERE public.pp_stage_student(p_access_token) IS NOT NULL
$$;
NOTIFY pgrst,'reload schema';
COMMIT;
