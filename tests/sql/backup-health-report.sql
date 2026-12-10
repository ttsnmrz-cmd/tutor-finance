-- Isolated staging only. Transaction rollback retains existing observations.
BEGIN;
DO $$
BEGIN
 IF has_function_privilege('anon','public.record_verified_backup_health(timestamptz,timestamptz)','EXECUTE')
 OR has_function_privilege('authenticated','public.record_verified_backup_health(timestamptz,timestamptz)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.record_verified_backup_health(timestamptz,timestamptz)','EXECUTE')
 THEN RAISE EXCEPTION 'wrong grants'; END IF;
END $$;
DELETE FROM system_health_private.observations WHERE metric IN ('backup_database','backup_weekly');
SET LOCAL ROLE service_role;
DO $$
DECLARE d timestamptz:=statement_timestamp()-interval '1 hour'; w timestamptz:=d-interval '2 days';
BEGIN
 IF public.record_verified_backup_health(d,w)<>2 THEN RAISE EXCEPTION 'insert failed'; END IF;
 IF public.record_verified_backup_health(d,w)<>0 THEN RAISE EXCEPTION 'duplicate write'; END IF;
 IF public.record_verified_backup_health(d-interval '1 hour',w-interval '1 hour')<>0 THEN RAISE EXCEPTION 'old receipt overwrote newer'; END IF;
 IF public.record_verified_backup_health(d+interval '10 minutes',NULL)<>1 THEN RAISE EXCEPTION 'daily update failed'; END IF;
 BEGIN
  PERFORM public.record_verified_backup_health(statement_timestamp()+interval '1 day',NULL);
  RAISE EXCEPTION 'future accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;
 END;
END $$;
RESET ROLE;
DO $$
BEGIN
 IF (SELECT count(*) FROM system_health_private.observations WHERE metric IN ('backup_database','backup_weekly'))<>2 THEN RAISE EXCEPTION 'lost observation'; END IF;
END $$;
ROLLBACK;
