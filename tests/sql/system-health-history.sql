BEGIN;
INSERT INTO system_health_private.observations(metric,measured_at,value,quota,reset_at)
VALUES ('logs_ingest',statement_timestamp()-interval '2 days',100,1000,statement_timestamp()+interval '10 days');
UPDATE system_health_private.observations SET measured_at=statement_timestamp()-interval '1 day',value=120 WHERE metric='logs_ingest';
UPDATE system_health_private.observations SET measured_at=statement_timestamp()-interval '1 day',value=130 WHERE metric='logs_ingest';
DO $$
BEGIN
  IF (SELECT count(*) FROM system_health_private.daily_history WHERE metric='logs_ingest')<>2 THEN RAISE EXCEPTION 'History did not keep one observation per day'; END IF;
  IF (SELECT max(value) FROM system_health_private.daily_history WHERE metric='logs_ingest')<>130 THEN RAISE EXCEPTION 'Latest observation not retained'; END IF;
  IF has_table_privilege('authenticated','system_health_private.daily_history','SELECT') OR has_table_privilege('anon','system_health_private.daily_history','SELECT') THEN RAISE EXCEPTION 'History table exposed'; END IF;
  IF has_function_privilege('authenticated','system_health_private.capture_daily_resources()','EXECUTE') OR has_function_privilege('anon','public.get_platform_system_health_with_history()','EXECUTE') THEN RAISE EXCEPTION 'Unexpected execution grant'; END IF;
END $$;
ROLLBACK;
