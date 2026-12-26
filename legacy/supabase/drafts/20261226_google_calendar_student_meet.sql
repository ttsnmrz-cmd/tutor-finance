-- Isolated calendar staging only. Apply after the mapping/control drafts.
-- Reuse the token-gated cabinet; never read Calendar data for legacy id-only links.
BEGIN;
CREATE FUNCTION public.get_secure_student_cabinet_with_calendar_meet(p_access_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE cabinet jsonb;
        lesson_meet jsonb;
BEGIN
 cabinet := public.get_secure_student_cabinet(p_access_token);
 IF jsonb_typeof(cabinet->'student') IS DISTINCT FROM 'object'
    OR jsonb_typeof(cabinet->'lessons') IS DISTINCT FROM 'array' THEN
   RETURN cabinet;
 END IF;
 SELECT COALESCE(jsonb_object_agg(l.id::text, to_jsonb(
   CASE WHEN scheduled.start_ms=k.last_synced_start_ms AND l.duration=k.last_synced_duration
        THEN k.meet_url ELSE NULL END)), '{}'::jsonb)
 INTO lesson_meet
 FROM public.lessons l
 JOIN google_calendar_private.lesson_links k ON k.lesson_id=l.id AND k.teacher_id=l.teacher_id
 CROSS JOIN LATERAL (
   SELECT CASE WHEN EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names tz WHERE tz.name=l.timezone)
                 AND l.time::text ~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
               THEN extract(epoch FROM ((l.date::date+l.time::time) AT TIME ZONE l.timezone))*1000 END AS start_ms
 ) scheduled
 WHERE l.student_id::text=cabinet->'student'->>'id'
   AND l.group_id IS NULL AND l.status IN ('pending','scheduled')
   AND scheduled.start_ms + (GREATEST(COALESCE(l.duration,0),0)+15)*60000 > extract(epoch FROM statement_timestamp())*1000
   AND EXISTS (SELECT 1 FROM jsonb_array_elements(cabinet->'lessons') row WHERE row->>'id'=l.id::text);
 -- A null value means linked, but room unavailable; the client must not guess
 -- another room. No calendar identifiers, attendee data, credentials or URLs
 -- from another student's lessons are included.
 RETURN cabinet || jsonb_build_object('calendar_meet',lesson_meet);
END;
$$;
REVOKE ALL ON FUNCTION public.get_secure_student_cabinet_with_calendar_meet(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_secure_student_cabinet_with_calendar_meet(uuid) TO anon, authenticated;
COMMIT;
