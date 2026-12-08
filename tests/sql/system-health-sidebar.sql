BEGIN;
DO $$
BEGIN
 IF has_function_privilege('anon','public.get_platform_health_sidebar()','EXECUTE') OR NOT has_function_privilege('authenticated','public.get_platform_health_sidebar()','EXECUTE') THEN RAISE EXCEPTION 'Incorrect sidebar grants'; END IF;
 IF has_table_privilege('authenticated','system_health_private.observations','SELECT') OR has_table_privilege('authenticated','system_health_private.daily_history','SELECT') THEN RAISE EXCEPTION 'Private data exposed'; END IF;
 IF public.platform_admin_is_admin() IS NOT TRUE THEN
   BEGIN
     PERFORM public.get_platform_health_sidebar();
     RAISE EXCEPTION 'Unauthorized sidebar read succeeded';
   EXCEPTION WHEN insufficient_privilege THEN NULL;
   END;
 END IF;
END $$;
ROLLBACK;
