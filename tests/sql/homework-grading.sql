\set ON_ERROR_STOP on
-- Run ONLY against a disposable, empty database.
DO $regression_setup$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
END $regression_setup$;
CREATE TABLE public.students(id uuid PRIMARY KEY,teacher_id uuid NOT NULL,archived boolean NOT NULL DEFAULT false);
CREATE TABLE public.student_portal_access(student_id uuid,teacher_id uuid,access_token uuid);
CREATE TABLE public.homework_assignments(id uuid PRIMARY KEY,student_id uuid,teacher_id uuid,status text,material_snapshot jsonb,answers jsonb);
CREATE FUNCTION public.notebook_token_student(p_access_token uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sid uuid; BEGIN SELECT s.id INTO STRICT sid FROM public.student_portal_access a JOIN public.students s ON s.id=a.student_id AND s.teacher_id=a.teacher_id WHERE a.access_token=p_access_token AND NOT s.archived; RETURN sid; EXCEPTION WHEN NO_DATA_FOUND OR TOO_MANY_ROWS THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END; $$;
CREATE FUNCTION public.get_secure_student_homework_material(p_access_token uuid,p_assignment_id uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('id',h.id,'answers',h.answers,'status',h.status,'plan',jsonb_build_object('blocks',
  (SELECT jsonb_agg((b-'teacherNote')||jsonb_build_object('items',(SELECT jsonb_agg(i-'expected' ORDER BY io) FROM jsonb_array_elements(b->'items') WITH ORDINALITY y(i,io))) ORDER BY bo)
   FROM jsonb_array_elements(h.material_snapshot->'blocks') WITH ORDINALITY x(b,bo) WHERE coalesce(b->>'hiddenFromStudent','false')<>'true')))
 FROM public.homework_assignments h WHERE h.id=p_assignment_id AND h.student_id=public.notebook_token_student(p_access_token);
$$;
INSERT INTO public.students VALUES ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000010',false),('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000010',false);
INSERT INTO public.student_portal_access VALUES ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000011'),('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012');
INSERT INTO public.homework_assignments VALUES ('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000010','in_progress',
 '{"blocks":[{"id":"columns","type":"text","choiceMode":"columns","columns":[{"id":"a"},{"id":"b"}],"items":[{"prompt":"Company","columnWordId":"w1","expected":"a"},{"prompt":"Tourist","columnWordId":"w2","expected":"b"}]},{"id":"tf","type":"true_false","items":[{"prompt":"One","expected":"True"},{"prompt":"Two","expected":"False"}]},{"id":"matching","type":"matching","teacherNote":"PRIVATE","items":[{"prompt":"hello","expected":"привет"}]},{"id":"hidden","type":"matching","hiddenFromStudent":true,"items":[{"prompt":"hidden","expected":"SECRET"}]}]}','{"columns:answers":{"w1":"a","w2":"a"}}');
-- Add a second teacher's independent assignment for the regular student flow.
INSERT INTO public.students VALUES
 ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000030',false);
INSERT INTO public.student_portal_access VALUES
 ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000030','00000000-0000-4000-8000-000000000013');
INSERT INTO public.homework_assignments
SELECT '00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000003',
       '00000000-0000-4000-8000-000000000030',status,material_snapshot,'{"columns:answers":{"w1":"b"}}'
FROM public.homework_assignments WHERE id='00000000-0000-4000-8000-000000000020';
\ir ../../legacy/supabase/drafts/20261201_homework_grading.sql
SET ROLE anon;
DO $$
DECLARE t uuid:='00000000-0000-4000-8000-000000000011'; other uuid:='00000000-0000-4000-8000-000000000012'; a uuid:='00000000-0000-4000-8000-000000000020'; r jsonb;
BEGIN
 r:=public.check_secure_student_homework(t,a,'columns','{"w1":"a","w2":"a"}');
 IF r IS DISTINCT FROM '{"w1":"correct","w2":"incorrect"}'::jsonb THEN RAISE EXCEPTION 'Column grading failed: %',r; END IF;
 r:=public.check_secure_student_homework(t,a,'columns','{"w1":"a"}');
 IF r IS DISTINCT FROM '{"w1":"correct","w2":"empty"}'::jsonb THEN RAISE EXCEPTION 'Empty grading failed: %',r; END IF;
 r:=public.check_secure_student_homework(t,a,'tf','{"0":"True","1":"True"}');
 IF r IS DISTINCT FROM '{"0":"correct","1":"incorrect"}'::jsonb THEN RAISE EXCEPTION 'True false grading failed: %',r; END IF;
 r:=public.get_secure_student_homework_practice_material(t,a);
 IF r#>>'{plan,blocks,2,items,0,expected}' IS DISTINCT FROM 'привет' OR r::text LIKE '%PRIVATE%' OR r::text LIKE '%SECRET%' OR r#>'{plan,blocks,0,items,0,expected}' IS NOT NULL OR r#>'{plan,blocks,1,items,0,expected}' IS NOT NULL THEN RAISE EXCEPTION 'Invalid matching projection'; END IF;
 IF public.get_secure_student_homework_practice_material(
     '00000000-0000-4000-8000-000000000013',
     '00000000-0000-4000-8000-000000000021'
   )->'answers' IS DISTINCT FROM '{"columns:answers":{"w1":"b"}}'::jsonb
 THEN RAISE EXCEPTION 'Second enrollment did not return its own saved work'; END IF;
 IF r->'answers' IS DISTINCT FROM '{"columns:answers":{"w1":"a","w2":"a"}}'::jsonb THEN RAISE EXCEPTION 'Answers changed'; END IF;
 BEGIN PERFORM public.check_secure_student_homework(other,a,'columns','{}'); RAISE EXCEPTION 'Cross-student grading allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF public.get_secure_student_homework_practice_material(other,a) IS NOT NULL THEN RAISE EXCEPTION 'Cross-student material allowed'; END IF;
 BEGIN PERFORM public.check_secure_student_homework(t,a,'hidden','{}'); RAISE EXCEPTION 'Hidden block exposed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
UPDATE public.homework_assignments SET status='submitted';
SET ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.check_secure_student_homework('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000020','columns','{}'); RAISE EXCEPTION 'Submitted work grading allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SELECT 'PASS homework grading and access checks';
