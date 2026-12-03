-- Draft for isolated Supabase rehearsal only. Do not apply to production before review.
BEGIN;
CREATE TABLE public.teacher_profiles (
 teacher_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 120),
 bio text NOT NULL DEFAULT '' CHECK (char_length(bio)<=4000),
 experience text NOT NULL DEFAULT '' CHECK (char_length(experience)<=500),
 education text NOT NULL DEFAULT '' CHECK (char_length(education)<=2000),
 certifications text NOT NULL DEFAULT '' CHECK (char_length(certifications)<=2000),
 specializations text NOT NULL DEFAULT '' CHECK (char_length(specializations)<=500),
 languages text NOT NULL DEFAULT '' CHECK (char_length(languages)<=500),
 contacts text NOT NULL DEFAULT '' CHECK (char_length(contacts)<=1000),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.teacher_profile_attachments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teacher_profiles(teacher_id) ON DELETE CASCADE,
 category text NOT NULL CHECK (category IN ('portrait','certificate','personal')),
 position integer NOT NULL CHECK ((category='portrait' AND position=0) OR (category<>'portrait' AND position BETWEEN 0 AND 7)),
 storage_path text NOT NULL UNIQUE,
 caption text NOT NULL DEFAULT '' CHECK (char_length(caption)<=300),
 UNIQUE(teacher_id,category,position) DEFERRABLE INITIALLY DEFERRED,
 CHECK (storage_path = teacher_id::text || '/' || id::text || '.jpg')
);
ALTER TABLE public.teacher_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_profile_attachments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teacher_profiles,public.teacher_profile_attachments FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.teacher_profiles TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.teacher_profile_attachments TO authenticated;
CREATE POLICY teacher_profile_owner ON public.teacher_profiles FOR ALL TO authenticated
 USING (teacher_id=(SELECT auth.uid())) WITH CHECK (teacher_id=(SELECT auth.uid()));
CREATE POLICY teacher_profile_attachment_owner ON public.teacher_profile_attachments FOR ALL TO authenticated
 USING (teacher_id=(SELECT auth.uid())) WITH CHECK (teacher_id=(SELECT auth.uid()));
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 VALUES ('teacher-profile-images','teacher-profile-images',false,2097152,ARRAY['image/jpeg']);
CREATE POLICY teacher_profile_image_read ON storage.objects FOR SELECT TO authenticated
 USING (bucket_id='teacher-profile-images' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
CREATE POLICY teacher_profile_image_insert ON storage.objects FOR INSERT TO authenticated
 WITH CHECK (bucket_id='teacher-profile-images' AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text
 AND EXISTS (SELECT 1 FROM public.teacher_profile_attachments a WHERE a.teacher_id=(SELECT auth.uid()) AND a.storage_path=name));
CREATE POLICY teacher_profile_image_delete ON storage.objects FOR DELETE TO authenticated
 USING (bucket_id='teacher-profile-images' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text
 AND NOT EXISTS (SELECT 1 FROM public.teacher_profile_attachments a WHERE a.storage_path=name));
-- Only the Edge service may call this reader; it signs only paths returned here.
CREATE FUNCTION public.get_teacher_profile_for_student(p_access_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE teacher uuid;
BEGIN
 SELECT s.teacher_id INTO STRICT teacher
 FROM public.student_portal_access a
 JOIN public.students s ON s.id=a.student_id AND s.teacher_id=a.teacher_id
 WHERE a.access_token=p_access_token AND NOT s.archived;
 RETURN (SELECT jsonb_build_object(
 'display_name',p.display_name,'bio',p.bio,'experience',p.experience,
 'education',p.education,'certifications',p.certifications,'specializations',p.specializations,
 'languages',p.languages,'contacts',p.contacts,
 'attachments',coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'category',a.category,'position',a.position,'caption',a.caption,'storage_path',a.storage_path) ORDER BY a.category,a.position) FROM public.teacher_profile_attachments a WHERE a.teacher_id=p.teacher_id),'[]'::jsonb))
 FROM public.teacher_profiles p WHERE p.teacher_id=teacher);
EXCEPTION WHEN NO_DATA_FOUND OR TOO_MANY_ROWS THEN
 RAISE EXCEPTION 'Profile unavailable' USING ERRCODE='42501';
END;
$$;
REVOKE ALL ON FUNCTION public.get_teacher_profile_for_student(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_teacher_profile_for_student(uuid) TO service_role;
-- Reorder two items atomically, scoped to the current authenticated teacher.
CREATE FUNCTION public.swap_teacher_profile_images(p_first uuid,p_second uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE first_row public.teacher_profile_attachments; second_row public.teacher_profile_attachments;
BEGIN
 SELECT * INTO STRICT first_row FROM public.teacher_profile_attachments WHERE id=p_first AND teacher_id=auth.uid() FOR UPDATE;
 SELECT * INTO STRICT second_row FROM public.teacher_profile_attachments WHERE id=p_second AND teacher_id=auth.uid() FOR UPDATE;
 IF first_row.category<>second_row.category OR first_row.category='portrait' THEN RAISE EXCEPTION 'Invalid reorder'; END IF;
 UPDATE public.teacher_profile_attachments SET position=CASE WHEN id=p_first THEN second_row.position ELSE first_row.position END
 WHERE teacher_id=auth.uid() AND id IN (p_first,p_second);
END;
$$;
REVOKE ALL ON FUNCTION public.swap_teacher_profile_images(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.swap_teacher_profile_images(uuid,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
