-- #529 review draft. Apply only in an authorized test environment.
BEGIN;

CREATE SCHEMA pp_snapshot_deadline;
REVOKE ALL ON SCHEMA pp_snapshot_deadline FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA pp_snapshot_deadline TO service_role;

CREATE FUNCTION pp_snapshot_deadline.has_possible_work(
    p_started_since timestamptz, p_now timestamptz
) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $deadline$
BEGIN
    RETURN EXISTS (
        SELECT 1
        FROM public.live_sessions s
        JOIN public.lessons l ON l.id = s.calendar_lesson_id AND l.teacher_id = s.teacher_id
        WHERE s.status = 'active' AND s.material_snapshot_id IS NOT NULL
          AND s.started_at >= p_started_since
          AND l.status IN ('pending', 'conducted')
          AND CASE WHEN l.time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
                   THEN ((l.date + l.time::time) AT TIME ZONE l.timezone)
                        + make_interval(mins => l.duration + 15) <= p_now
              END
    );
EXCEPTION WHEN data_exception THEN
    -- An unrecognized zone or an unrepresentable timestamp belongs to the old path.
    RETURN true;
END;
$deadline$;
REVOKE ALL ON FUNCTION pp_snapshot_deadline.has_possible_work(timestamptz,timestamptz)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION pp_snapshot_deadline.has_possible_work(timestamptz,timestamptz)
    TO service_role;

CREATE OR REPLACE FUNCTION public.finish_due_snapshot_sessions(p_started_since timestamptz)
RETURNS void LANGUAGE sql SET search_path='' AS $$
 UPDATE public.live_sessions s
 SET status='completed', ended_at=coalesce(s.ended_at,now()), updated_at=now()
 FROM public.lessons l
 JOIN pg_catalog.pg_timezone_names tz ON tz.name=l.timezone
 WHERE l.id=s.calendar_lesson_id AND l.teacher_id=s.teacher_id
   AND s.status='active' AND s.material_snapshot_id IS NOT NULL
   AND s.started_at>=p_started_since
   AND l.status IN ('pending','conducted')
   AND (
       SELECT pp_snapshot_deadline.has_possible_work(p_started_since, now())
   )
   AND CASE WHEN l.time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
            THEN ((l.date + l.time::time) AT TIME ZONE tz.name)
                 + make_interval(mins => l.duration+15) <= now()
       END;
$$;
COMMIT;
