\set ON_ERROR_STOP on
-- Run only against an empty, disposable database.
\ir homework-grading.sql

CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
$$;
CREATE TABLE public.teaching_lesson_plans(id uuid PRIMARY KEY,teacher_id uuid NOT NULL,body jsonb);
ALTER TABLE public.homework_assignments ADD COLUMN material_plan_id uuid;
ALTER TABLE public.homework_assignments ADD COLUMN updated_at timestamptz NOT NULL DEFAULT '2026-12-01 10:00:00+00';
CREATE TEMP TABLE saved_homework AS SELECT * FROM public.homework_assignments WHERE false;

-- Six stable IDs, two intentionally removed blank lines, like the reported case.
DO $$
DECLARE
 assignment uuid:='00000000-0000-4000-8000-000000000020';
 teacher uuid:='00000000-0000-4000-8000-000000000010';
 source_id uuid:='00000000-0000-4000-8000-000000000030';
 original jsonb; source jsonb; shared jsonb; odd jsonb; fresh jsonb; protected jsonb;
 old_text text:=E'⟦choice:a⟧ \n\n⟦choice:b⟧ \n⟦choice:c⟧  \n\n⟦choice:d⟧  \n⟦choice:e⟧ \n⟦choice:f⟧';
 new_text text:=E'⟦choice:a⟧ \n⟦choice:b⟧ \n⟦choice:c⟧  \n⟦choice:d⟧  \n⟦choice:e⟧ \n⟦choice:f⟧';
BEGIN
 SELECT material_snapshot INTO original FROM public.homework_assignments WHERE id=assignment;
 odd:=jsonb_build_object('id','odd','type','text','choiceMode','inline','content',old_text,'items',
  (SELECT jsonb_agg(jsonb_build_object('inlineChoiceId',x,'prompt','word','options',jsonb_build_array('word','other'),'expected','word','choiceAnswerIndex',0)) FROM unnest(ARRAY['a','b','c','d','e','f']) x));
 fresh:=jsonb_set(odd,'{content}',to_jsonb(new_text));
 fresh:=fresh||jsonb_build_object('editorFormatting',jsonb_build_object('content',jsonb_build_object('plain',new_text,'html',replace(new_text,E'\n','<br>'))));
 shared:='{"id":"rich","type":"text","content":"Hello world","items":[],"editorFormatting":{"content":{"plain":"Hello world","html":"<p>Hello world</p>"}}}'::jsonb;
 protected:='{"id":"protected","type":"text","content":"Hello world","items":[],"editorFormatting":{"content":{"plain":"Hello world","html":"<p>Hello world</p><span data-answer-field=\"abc\">□</span>"}}}'::jsonb;
 original:=jsonb_set(original,'{blocks}',original->'blocks'||jsonb_build_array(odd,shared,protected));
 original:=jsonb_set(original,'{blocks,0,content}',to_jsonb('Company or tourist'::text));
 source:=jsonb_set(original,'{blocks,0,items,0,expected}',to_jsonb('b'::text));
 source:=jsonb_set(source,'{blocks,0,content}',to_jsonb(E'Company\nor tourist'::text));
 source:=jsonb_set(source,'{blocks,4}',fresh);
 source:=jsonb_set(source,'{blocks,5,editorFormatting,content,html}',to_jsonb('<p><strong>Hello</strong> world</p>'::text));
 source:=jsonb_set(source,'{blocks,6,editorFormatting,content,html}',to_jsonb('<p>Hello world</p>'::text));
 source:=jsonb_set(source,'{blocks}',source->'blocks'||jsonb_build_array(jsonb_build_object('id','new','content','Unassigned')));
 UPDATE public.homework_assignments SET material_snapshot=original,material_plan_id=source_id WHERE id=assignment;
 INSERT INTO public.teaching_lesson_plans VALUES(source_id,teacher,source);
END $$;
INSERT INTO saved_homework SELECT * FROM public.homework_assignments;

\ir ../../legacy/supabase/drafts/20261201_homework_display_sync.sql

SET ROLE anon;
DO $$
DECLARE t uuid:='00000000-0000-4000-8000-000000000011'; other uuid:='00000000-0000-4000-8000-000000000012'; a uuid:='00000000-0000-4000-8000-000000000020'; r jsonb;
BEGIN
 r:=public.get_secure_student_homework_display_material(t,a);
 IF r->>'status' IS DISTINCT FROM 'submitted' OR r->'answers' IS DISTINCT FROM '{"columns:answers":{"w1":"a","w2":"a"}}'::jsonb THEN RAISE EXCEPTION 'Answers or status changed'; END IF;
 IF r#>>'{plan,blocks,3,content}' IS DISTINCT FROM E'⟦choice:a⟧ \n⟦choice:b⟧ \n⟦choice:c⟧  \n⟦choice:d⟧  \n⟦choice:e⟧ \n⟦choice:f⟧' THEN RAISE EXCEPTION 'Odd word blank lines not synchronized: %',r#>>'{plan,blocks,3,content}'; END IF;
 IF r#>>'{plan,blocks,4,editorFormatting,content,html}' IS DISTINCT FROM '<p><strong>Hello</strong> world</p>' THEN RAISE EXCEPTION 'Simple visual emphasis did not synchronize'; END IF;
 IF r#>>'{plan,blocks,5,editorFormatting,content,html}' NOT LIKE '%data-answer-field%' THEN RAISE EXCEPTION 'Protected field changed'; END IF;
 IF r#>>'{plan,blocks,0,content}' IS DISTINCT FROM 'Company or tourist' OR r#>'{plan,blocks,0,items,0,expected}' IS NOT NULL THEN RAISE EXCEPTION 'Changed answer key was imported'; END IF;
 IF r#>>'{plan,blocks,2,items,0,expected}' IS DISTINCT FROM 'привет' OR r::text LIKE '%PRIVATE%' OR r::text LIKE '%SECRET%' OR r::text LIKE '%Unassigned%' OR r#>'{plan,blocks,3,items,0,expected}' IS NOT NULL THEN RAISE EXCEPTION 'Existing filtered projection changed or secret exposed'; END IF;
 IF public.get_secure_student_homework_display_material(other,a) IS NOT NULL THEN RAISE EXCEPTION 'Cross-student projection allowed'; END IF;
 BEGIN PERFORM public.get_teacher_homework_display_plan(a); RAISE EXCEPTION 'Anonymous teacher access allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000010',false);
DO $$
DECLARE a uuid:='00000000-0000-4000-8000-000000000020'; r jsonb;
BEGIN
 r:=public.get_teacher_homework_display_plan(a);
 IF r#>>'{blocks,4,content}' LIKE E'%\n\n%' OR r#>>'{blocks,4,items,0,expected}' IS DISTINCT FROM 'word' THEN RAISE EXCEPTION 'Teacher review does not match safe student presentation'; END IF;
 IF r#>>'{blocks,0,items,0,expected}' IS DISTINCT FROM 'a' THEN RAISE EXCEPTION 'Teacher original key changed'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000099',false);
DO $$ BEGIN
 BEGIN PERFORM public.get_teacher_homework_display_plan('00000000-0000-4000-8000-000000000020'); RAISE EXCEPTION 'Other teacher access allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

DO $$
DECLARE o jsonb; n jsonb; r jsonb;
BEGIN
 SELECT material_snapshot INTO o FROM saved_homework;
 -- Check all persisted columns, including snapshot and modified timestamp.
 IF EXISTS ((SELECT * FROM public.homework_assignments EXCEPT SELECT * FROM saved_homework) UNION ALL (SELECT * FROM saved_homework EXCEPT SELECT * FROM public.homework_assignments)) THEN RAISE EXCEPTION 'Persisted homework changed'; END IF;
 -- Actual content change, changed IDs, unsafe HTML, and missing source all fail closed.
 n:=jsonb_set(o,'{blocks,4,content}',to_jsonb('New question'::text));
 IF public.pp_homework_display_overlay(o,o,n) IS DISTINCT FROM o THEN RAISE EXCEPTION 'New question imported'; END IF;
 n:=jsonb_set(o,'{blocks,4,items,0,inlineChoiceId}',to_jsonb('new-id'::text));
 IF public.pp_homework_display_overlay(o,o,n) IS DISTINCT FROM o THEN RAISE EXCEPTION 'New choice ID imported'; END IF;
 n:=jsonb_set(o,'{blocks,5,editorFormatting,content,html}',to_jsonb('<p onclick="alert(1)">Hello world</p>'::text));
 IF public.pp_homework_display_overlay(o,o,n) IS DISTINCT FROM o THEN RAISE EXCEPTION 'Unsafe markup imported'; END IF;
 IF public.pp_homework_display_overlay(o,o,NULL) IS DISTINCT FROM o THEN RAISE EXCEPTION 'Missing source changed homework'; END IF;
END $$;
SELECT 'PASS read-only homework formatting overlay, access and unchanged answers';
