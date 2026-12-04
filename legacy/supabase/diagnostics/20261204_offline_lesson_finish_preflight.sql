-- #277 production preflight. Run the entire script in Supabase SQL Editor.
-- All required checks must be true. The active-session count is a release gate.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '15s';

DO $preflight$
DECLARE job record;
BEGIN
 IF to_regclass('cron.job') IS NULL THEN
  RAISE NOTICE 'cron.job is unavailable. Stop before applying the migration.';
  RETURN;
 END IF;
 FOR job IN SELECT jobname, active, schedule, database, username
            FROM cron.job
            WHERE jobname IN ('auto-complete-lessons-every-minute','finish-due-snapshot-sessions')
            ORDER BY jobname
 LOOP
  IF job.jobname='finish-due-snapshot-sessions' THEN
   RAISE EXCEPTION 'The #277 cron job already exists. Review the current installation before proceeding.';
  END IF;
  RAISE NOTICE 'Job %, active %, schedule %, database %, role %',
   job.jobname,job.active,job.schedule,job.database,job.username;
 END LOOP;
END
$preflight$;

WITH signatures AS (
 SELECT to_regprocedure('public.get_snapshot_progress(uuid,uuid,uuid,uuid)') AS reader,
        to_regprocedure('public.save_snapshot_progress(uuid,uuid,uuid,bigint,jsonb,uuid)') AS writer,
        to_regprocedure('public.finish_calendar_live_session(uuid,uuid,jsonb)') AS strict_finish,
        to_regprocedure('public.access_snapshot_progress(uuid,uuid,uuid,uuid,boolean)') AS access_check,
        to_regprocedure('public.previous_snapshot_state(uuid,uuid,uuid)') AS previous_state
 ), required AS (
SELECT check_name, coalesce(passed,false) AS passed
FROM signatures
CROSS JOIN LATERAL (VALUES
 ('snapshot RPC dependencies', reader IS NOT NULL AND writer IS NOT NULL AND strict_finish IS NOT NULL
   AND access_check IS NOT NULL AND previous_state IS NOT NULL
   AND to_regprocedure('public.get_snapshot_finish_state(uuid)') IS NOT NULL),
 ('student and teacher reader grants', has_function_privilege('anon',reader,'EXECUTE')
   AND has_function_privilege('authenticated',reader,'EXECUTE')),
 ('strict finish callable by the owning teacher', has_function_privilege('authenticated',strict_finish,'EXECUTE')
   AND pg_get_functiondef(strict_finish) ~* 'teacher_id[[:space:]]*=[[:space:]]*auth\.uid\(\)'),
 ('reader delegates to scoped authorization', pg_get_functiondef(reader) ~* 'access_snapshot_progress'),
 ('save locks the session and checks write authorization',
   pg_get_functiondef(writer) ~* 'live_sessions[^;]+FOR[[:space:]]+SHARE'
   AND pg_get_functiondef(writer) ~* 'access_snapshot_progress[^;]+true'),
 ('strict finish locks the session and checks revisions',
   pg_get_functiondef(strict_finish) ~* 'live_sessions[^;]+FOR[[:space:]]+UPDATE'
   AND pg_get_functiondef(strict_finish) ~* 'live_snapshot_finish_ack'
   AND pg_get_functiondef(strict_finish) ~* 'p_revisions'),
 ('snapshot storage', to_regclass('public.live_sessions') IS NOT NULL
   AND to_regclass('public.live_session_participants') IS NOT NULL
   AND to_regclass('public.live_snapshot_progress') IS NOT NULL
   AND to_regclass('public.live_snapshot_finish_ack') IS NOT NULL
   AND to_regclass('public.calendar_live_notes') IS NOT NULL),
 ('calendar timing columns',
   (SELECT count(*)=5 FROM information_schema.columns WHERE table_schema='public' AND table_name='lessons'
    AND (column_name,data_type) IN (('date','date'),('time','text'),('timezone','text'),('duration','integer'),('status','text')))),
 ('pg_cron active on this database',
   EXISTS (SELECT 1 FROM pg_extension WHERE extname='pg_cron')
   AND current_setting('cron.launch_active_jobs',true)='on'
   AND current_setting('cron.database_name',true)=current_database()),
 ('migration role can schedule and complete sessions',
   has_function_privilege(current_user,to_regprocedure('cron.schedule(text,text,text)'),'EXECUTE')
   AND has_table_privilege(current_user,to_regclass('public.lessons'),'SELECT')
   AND has_table_privilege(current_user,to_regclass('public.live_sessions'),'SELECT')
   AND has_table_privilege(current_user,to_regclass('public.live_sessions'),'UPDATE')
   AND (SELECT r.rolsuper OR r.rolbypassrls OR (c.relowner=r.oid AND NOT c.relforcerowsecurity)
        OR NOT c.relrowsecurity
        FROM pg_class c JOIN pg_roles r ON r.rolname=current_user
        WHERE c.oid=to_regclass('public.live_sessions'))),
 ('new functions not yet installed',
   to_regprocedure('public.get_snapshot_progress_with_status(uuid,uuid,uuid,uuid)') IS NULL
   AND to_regprocedure('public.finish_calendar_live_session_with_saved_progress(uuid,uuid,jsonb,uuid[])') IS NULL
   AND to_regprocedure('public.finish_due_snapshot_sessions(timestamptz)') IS NULL)
) AS checks(check_name,passed)
), active AS (
 SELECT count(*) AS session_count FROM public.live_sessions
 WHERE status='active' AND material_snapshot_id IS NOT NULL
)
SELECT check_name,passed,NULL::text AS details FROM required
UNION ALL
SELECT 'release_window_clear',session_count=0,'active_snapshot_sessions='||session_count FROM active
UNION ALL
SELECT 'pr203_guarded_topics_present',NULL,
       (to_regprocedure('public.platform_live_topic(uuid,uuid)') IS NOT NULL)::text
UNION ALL
SELECT 'legacy_strict_finish_anon_grant',NULL,
       has_function_privilege('anon',to_regprocedure('public.finish_calendar_live_session(uuid,uuid,jsonb)'),'EXECUTE')::text;
ROLLBACK;
