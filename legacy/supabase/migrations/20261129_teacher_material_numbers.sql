-- Assign permanent per-folder numbers without changing existing lesson bodies or timestamps.
BEGIN;
LOCK TABLE public.teaching_lesson_plans IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE public.teacher_material_number_counters (
 teacher_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 folder_key text NOT NULL,
 last_number integer NOT NULL CHECK(last_number>=0),
 PRIMARY KEY(teacher_id,folder_key)
);
CREATE TABLE public.teacher_material_numbers (
 material_id uuid PRIMARY KEY REFERENCES public.teaching_lesson_plans(id) ON DELETE CASCADE,
 teacher_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 folder_key text NOT NULL,
 number integer NOT NULL CHECK(number>0),
 UNIQUE(teacher_id,folder_key,number)
);
ALTER TABLE public.teacher_material_number_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_material_numbers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teacher_material_number_counters,public.teacher_material_numbers FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.teacher_material_numbers TO authenticated;
CREATE POLICY teacher_material_numbers_read ON public.teacher_material_numbers FOR SELECT TO authenticated
 USING (teacher_id=(SELECT auth.uid()));
-- Prefer creation date if available in the deployed schema; older schemas only guarantee updated_at.
INSERT INTO public.teacher_material_numbers(material_id,teacher_id,folder_key,number)
SELECT p.id,p.teacher_id,coalesce(p.section_id::text,'root'),
 row_number() OVER(PARTITION BY p.teacher_id,p.section_id ORDER BY
 coalesce(nullif(to_jsonb(p)->>'created_at','')::timestamptz,p.updated_at) ASC NULLS LAST,p.id)::integer
FROM public.teaching_lesson_plans p;
INSERT INTO public.teacher_material_number_counters(teacher_id,folder_key,last_number)
SELECT teacher_id,folder_key,max(number) FROM public.teacher_material_numbers GROUP BY teacher_id,folder_key;
CREATE FUNCTION public.assign_teacher_material_number()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE folder text:=coalesce(NEW.section_id::text,'root'); assigned integer;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF OLD.teacher_id IS NOT DISTINCT FROM NEW.teacher_id AND OLD.section_id IS NOT DISTINCT FROM NEW.section_id THEN RETURN NEW; END IF;
 END IF;
 INSERT INTO public.teacher_material_number_counters(teacher_id,folder_key,last_number)
 VALUES(NEW.teacher_id,folder,1)
 ON CONFLICT(teacher_id,folder_key) DO UPDATE SET last_number=public.teacher_material_number_counters.last_number+1
 RETURNING last_number INTO assigned;
 INSERT INTO public.teacher_material_numbers(material_id,teacher_id,folder_key,number)
 VALUES(NEW.id,NEW.teacher_id,folder,assigned)
 ON CONFLICT(material_id) DO UPDATE SET teacher_id=EXCLUDED.teacher_id,folder_key=EXCLUDED.folder_key,number=EXCLUDED.number;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.assign_teacher_material_number() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER assign_teacher_material_number
 AFTER INSERT OR UPDATE OF teacher_id,section_id ON public.teaching_lesson_plans
 FOR EACH ROW EXECUTE FUNCTION public.assign_teacher_material_number();
NOTIFY pgrst,'reload schema';
COMMIT;
