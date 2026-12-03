CREATE OR REPLACE FUNCTION public.get_public_student_lesson_material(
  p_student_id uuid, p_calendar_lesson_id bigint, p_if_version text
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  WITH payload AS MATERIALIZED (
    SELECT public.get_public_student_lesson_material(p_student_id, p_calendar_lesson_id)::jsonb AS body
  ), versioned AS MATERIALIZED (
    SELECT body, md5(body::text) AS version FROM payload
  )
  SELECT jsonb_build_object('version', version, 'changed', version IS DISTINCT FROM p_if_version)
    || CASE WHEN version IS DISTINCT FROM p_if_version
       THEN jsonb_build_object('data', body) ELSE '{}'::jsonb END
  FROM versioned;
$$;
REVOKE ALL ON FUNCTION public.get_public_student_lesson_material(uuid, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_student_lesson_material(uuid, bigint, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_secure_student_lesson_material(
  p_access_token uuid, p_calendar_lesson_id bigint, p_if_version text
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  WITH payload AS MATERIALIZED (
    SELECT public.get_secure_student_lesson_material(p_access_token, p_calendar_lesson_id)::jsonb AS body
  ), versioned AS MATERIALIZED (
    SELECT body, md5(body::text) AS version FROM payload
  )
  SELECT jsonb_build_object('version', version, 'changed', version IS DISTINCT FROM p_if_version)
    || CASE WHEN version IS DISTINCT FROM p_if_version
       THEN jsonb_build_object('data', body) ELSE '{}'::jsonb END
  FROM versioned;
$$;
REVOKE ALL ON FUNCTION public.get_secure_student_lesson_material(uuid, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_secure_student_lesson_material(uuid, bigint, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_public_calendar_notes(
  p_student_id uuid, p_calendar_lesson_id bigint, p_if_version text
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  WITH payload AS MATERIALIZED (
    SELECT public.get_public_calendar_notes(p_student_id, p_calendar_lesson_id)::jsonb AS body
  ), versioned AS MATERIALIZED (
    SELECT body, md5(body::text) AS version FROM payload
  )
  SELECT jsonb_build_object('version', version, 'changed', version IS DISTINCT FROM p_if_version)
    || CASE WHEN version IS DISTINCT FROM p_if_version
       THEN jsonb_build_object('data', body) ELSE '{}'::jsonb END
  FROM versioned;
$$;
REVOKE ALL ON FUNCTION public.get_public_calendar_notes(uuid, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_calendar_notes(uuid, bigint, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_secure_calendar_notes(
  p_access_token uuid, p_calendar_lesson_id bigint, p_if_version text
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  WITH payload AS MATERIALIZED (
    SELECT public.get_secure_calendar_notes(p_access_token, p_calendar_lesson_id)::jsonb AS body
  ), versioned AS MATERIALIZED (
    SELECT body, md5(body::text) AS version FROM payload
  )
  SELECT jsonb_build_object('version', version, 'changed', version IS DISTINCT FROM p_if_version)
    || CASE WHEN version IS DISTINCT FROM p_if_version
       THEN jsonb_build_object('data', body) ELSE '{}'::jsonb END
  FROM versioned;
$$;
REVOKE ALL ON FUNCTION public.get_secure_calendar_notes(uuid, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_secure_calendar_notes(uuid, bigint, text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
