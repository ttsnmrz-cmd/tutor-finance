-- Read-only. Run on the isolated STAGING project; does not identify a project's environment.
WITH required(table_schema,table_name,column_name) AS (VALUES
 ('auth','users','id'),
 ('public','students','id'),('public','students','teacher_id'),('public','students','name'),('public','students','archived'),('public','students','price'),
 ('public','lessons','id'),('public','lessons','teacher_id'),('public','lessons','student_id'),('public','lessons','student'),('public','lessons','series_id'),('public','lessons','group_id'),('public','lessons','date'),('public','lessons','time'),('public','lessons','timezone'),('public','lessons','status'),('public','lessons','duration'),('public','lessons','price'),
 ('public','live_sessions','teacher_id'),('public','live_sessions','calendar_lesson_id')
)
SELECT r.*,c.data_type,c.udt_name,c.is_nullable,c.column_default,
 CASE WHEN c.column_name IS NULL THEN 'MISSING' ELSE 'PRESENT' END AS check_result
FROM required r LEFT JOIN information_schema.columns c USING(table_schema,table_name,column_name)
ORDER BY r.table_schema,r.table_name,r.column_name;

SELECT to_regnamespace('google_calendar_private') IS NOT NULL AS private_schema_already_exists,
 to_regprocedure('public.pp_google_calendar_control(uuid,text,jsonb)') IS NOT NULL AS control_rpc_already_exists,
 to_regprocedure('public.get_platform_access_state()') IS NOT NULL AS access_rpc_exists;
-- Review all NOT NULL lesson fields without defaults and enabled triggers before import.
SELECT column_name,data_type,column_default,is_identity
FROM information_schema.columns WHERE table_schema='public' AND table_name='lessons' AND is_nullable='NO'
ORDER BY ordinal_position;
SELECT tgname,tgenabled FROM pg_catalog.pg_trigger WHERE tgrelid=to_regclass('public.lessons') AND NOT tgisinternal ORDER BY tgname;
