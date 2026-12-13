-- #491. Install before publishing the client. Existing readers remain callable.
BEGIN;

CREATE FUNCTION public.get_public_student_live_resources(
  p_student_id uuid, p_calendar_lesson_id bigint,
  p_material_version text, p_notes_version text
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'material', public.get_public_student_lesson_material(p_student_id, p_calendar_lesson_id, p_material_version),
    'notes', public.get_public_calendar_notes(p_student_id, p_calendar_lesson_id, p_notes_version)
  );
$$;

CREATE FUNCTION public.get_secure_student_live_resources(
  p_access_token uuid, p_calendar_lesson_id bigint,
  p_material_version text, p_notes_version text
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'material', public.get_secure_student_lesson_material(p_access_token, p_calendar_lesson_id, p_material_version),
    'notes', public.get_secure_calendar_notes(p_access_token, p_calendar_lesson_id, p_notes_version)
  );
$$;

REVOKE ALL ON FUNCTION public.get_public_student_live_resources(uuid,bigint,text,text),
  public.get_secure_student_live_resources(uuid,bigint,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_student_live_resources(uuid,bigint,text,text),
  public.get_secure_student_live_resources(uuid,bigint,text,text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
