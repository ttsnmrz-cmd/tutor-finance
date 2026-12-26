-- Additive read-only administration directory. Review and test on staging first.
-- Existing role assignments, RLS, teacher controls and dashboard v2 remain unchanged.
BEGIN;
CREATE OR REPLACE FUNCTION public.get_platform_admin_directory_v1()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF NOT public.platform_admin_is_admin() THEN
  RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501';
 END IF;
 RETURN jsonb_build_object(
  'version',1,
  'administrators',COALESCE((
   SELECT jsonb_agg(jsonb_build_object(
    'id',u.id,'email',u.email,
    'name',COALESCE(NULLIF(trim(p.name),''),NULLIF(trim(u.raw_user_meta_data->>'full_name'),''),NULLIF(trim(u.raw_user_meta_data->>'name'),'')),
    'admin_since',a.created_at,
    'last_seen_at',GREATEST(t.last_seen_at,u.last_sign_in_at)
   ) ORDER BY a.created_at,u.id)
   FROM public.platform_admins a
   JOIN auth.users u ON u.id=a.user_id
   LEFT JOIN public.profiles p ON p.id=u.id
   LEFT JOIN public.platform_teacher_activity t ON t.user_id=u.id
  ),'[]'::jsonb),
  'resources',jsonb_build_object(
   'active_students',(SELECT count(*) FROM public.students WHERE archived IS NOT TRUE),
   'materials',(SELECT count(*) FROM public.teaching_lesson_plans)
  ) || (
   SELECT jsonb_build_object(
    'classroom_file_count',count(*),
    'classroom_unknown_files',count(*) FILTER(WHERE bytes IS NULL),
    'classroom_storage_bytes',CASE WHEN count(*) FILTER(WHERE bytes IS NULL)>0 THEN NULL ELSE COALESCE(sum(bytes),0) END
   )
   FROM (
    SELECT CASE WHEN (metadata->>'size') ~ '^[0-9]{1,18}$' THEN (metadata->>'size')::numeric END bytes
    FROM storage.objects WHERE bucket_id IN ('classroom-images','classroom-media','teacher-documents')
   ) files
  )
 );
END $$;
REVOKE ALL ON FUNCTION public.get_platform_admin_directory_v1() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.get_platform_admin_directory_v1() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
