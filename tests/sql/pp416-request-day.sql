-- Isolated blank System Health fixture only.
BEGIN;
DO $$
DECLARE d date := (statement_timestamp() AT TIME ZONE 'UTC')::date-1;
BEGIN
  PERFORM system_health_private.record_request_day(d,12,2,1);
  PERFORM system_health_private.record_request_day(d,11,2,0);
  PERFORM system_health_private.record_request_day(d-1,15,1,1);
  IF (SELECT count(*) FROM system_health_private.daily_history WHERE sample_day IN (d,d-1)
      AND metric IN ('rest_requests','realtime_requests','errors_5xx'))<>6
     OR (SELECT value FROM system_health_private.observations WHERE metric='rest_requests') IS DISTINCT FROM 11
     OR (SELECT value FROM system_health_private.daily_history WHERE metric='errors_5xx' AND sample_day=d) IS DISTINCT FROM 0
  THEN RAISE EXCEPTION 'Invalid history or stale overwrite'; END IF;
  IF has_function_privilege('authenticated','system_health_private.record_request_day(date,bigint,bigint,bigint)','EXECUTE')
     OR has_function_privilege('anon','system_health_private.record_request_day(date,bigint,bigint,bigint)','EXECUTE')
  THEN RAISE EXCEPTION 'Unexpected writer'; END IF;
  BEGIN
    PERFORM system_health_private.record_request_day(d+1,1,2,3);
    RAISE EXCEPTION 'Accepted partial day';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
END $$;
ROLLBACK;
