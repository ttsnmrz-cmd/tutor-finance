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
   AND CASE WHEN l.time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
            THEN ((l.date + l.time::time) AT TIME ZONE tz.name)
                 + make_interval(mins => l.duration+15) <= now()
       END;
$$;
REVOKE ALL ON FUNCTION public.finish_due_snapshot_sessions(timestamptz)
 FROM PUBLIC,anon,authenticated;

-- Only sessions started after activation are eligible. Schedule during a gap
-- between lessons so the first run does not close historical active rows.
SELECT cron.schedule('finish-due-snapshot-sessions','* * * * *',
 format('SELECT public.finish_due_snapshot_sessions(%L::timestamptz)',now()));
NOTIFY pgrst, 'reload schema';
COMMIT;
