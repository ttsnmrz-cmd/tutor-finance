-- Read-only preflight: schema and configuration metadata, no teacher records.
SELECT table_schema,table_name,column_name,data_type
FROM information_schema.columns
WHERE (table_schema='public' AND table_name IN ('platform_admins','platform_teacher_activity','profiles','students','lessons','teaching_lesson_plans','homework_assignments'))
 OR (table_schema='storage' AND table_name='objects')
 OR (table_schema='auth' AND table_name='users')
ORDER BY table_schema,table_name,ordinal_position;
SELECT schemaname,tablename,policyname,roles,cmd FROM pg_policies
WHERE schemaname IN ('public','storage','realtime') ORDER BY schemaname,tablename,policyname;
SELECT n.nspname,c.relname,c.relrowsecurity,c.relforcerowsecurity
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN ('public','storage','realtime') AND c.relkind IN ('r','p') ORDER BY 1,2;
SELECT r.rolname,d.datname,cfg.setting FROM pg_db_role_setting s
LEFT JOIN pg_roles r ON r.oid=s.setrole LEFT JOIN pg_database d ON d.oid=s.setdatabase
CROSS JOIN LATERAL unnest(s.setconfig) cfg(setting)
WHERE cfg.setting LIKE 'pgrst.db_pre_request=%';
SELECT id,public FROM storage.buckets WHERE id IN ('classroom-images','classroom-media');
SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),p.prosecdef
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'
AND has_function_privilege('authenticated',p.oid,'EXECUTE') ORDER BY p.proname;
