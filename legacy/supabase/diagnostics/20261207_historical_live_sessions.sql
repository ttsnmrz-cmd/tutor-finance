-- Read-only inventory before closing historical live sessions. No attendance,
-- financial, snapshot, answer, note or session mutation.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '15s';
WITH active AS (
 SELECT s.id AS session_id,s.calendar_lesson_id,s.started_at,s.ended_at,
        s.material_snapshot_id IS NOT NULL AS has_snapshot,
        l.status AS calendar_status,l.date,l.time,l.timezone,l.duration,
        CASE WHEN l.date IS NOT NULL AND tz.name IS NOT NULL AND l.duration > 0
                   AND l.time ~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
             THEN ((l.date + l.time::time) AT TIME ZONE tz.name)
                    + make_interval(mins => l.duration+15) END AS close_after
 FROM public.live_sessions s
 LEFT JOIN public.lessons l ON l.id=s.calendar_lesson_id AND l.teacher_id=s.teacher_id
 LEFT JOIN pg_catalog.pg_timezone_names tz ON tz.name=l.timezone
 WHERE s.status='active'
)
SELECT jsonb_build_object(
 'active_count',(SELECT count(*) FROM active),
 'overdue_snapshot_count',(SELECT count(*) FROM active WHERE close_after<=now() AND has_snapshot),
 'overdue_legacy_count',(SELECT count(*) FROM active WHERE close_after<=now() AND NOT has_snapshot),
 'invalid_schedule_count',(SELECT count(*) FROM active WHERE close_after IS NULL),
 'sessions',coalesce((SELECT jsonb_agg(to_jsonb(a)||jsonb_build_object('overdue',close_after<=now()) ORDER BY close_after NULLS LAST) FROM active a),'[]'::jsonb),
 'cron',coalesce((SELECT jsonb_agg(jsonb_build_object('jobname',jobname,'active',active,'schedule',schedule,'command',command))
                   FROM cron.job WHERE jobname='finish-due-snapshot-sessions'),'[]'::jsonb)
) AS audit;
ROLLBACK;
