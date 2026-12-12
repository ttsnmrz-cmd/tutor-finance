-- #529 rollback restores the exact #451 guard and preserves its ACL.
BEGIN;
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
   AND EXISTS (
       SELECT 1 FROM public.live_sessions candidate
       WHERE candidate.status='active' AND candidate.material_snapshot_id IS NOT NULL
         AND candidate.started_at>=p_started_since
   )
   AND CASE WHEN l.time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
            THEN ((l.date + l.time::time) AT TIME ZONE tz.name)
                 + make_interval(mins => l.duration+15) <= now()
       END;
$$;
DROP FUNCTION pp_snapshot_deadline.has_possible_work(timestamptz,timestamptz);
DROP SCHEMA pp_snapshot_deadline;
COMMIT;
