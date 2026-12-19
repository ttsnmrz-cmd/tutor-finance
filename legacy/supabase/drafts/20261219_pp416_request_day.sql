-- Staging only, after 20261206_system_health_extra_quotas.sql.
BEGIN;
ALTER TABLE system_health_private.daily_history DROP CONSTRAINT daily_history_metric_check;
ALTER TABLE system_health_private.daily_history ADD CONSTRAINT daily_history_metric_check
  CHECK (metric IN ('database_bytes','storage_bytes','database_billing','storage_billing',
    'egress_uncached','egress_cached','logs_ingest','edge_invocations','realtime_messages',
    'log_query','realtime_peak_connections','monthly_active_users',
    'rest_requests','realtime_requests','errors_5xx'));

-- Only completed UTC days. Keep these out of the generic observation trigger
-- so a partial manual reading cannot overwrite a complete day in history.
CREATE FUNCTION system_health_private.record_request_day(
  d date, rest bigint, realtime bigint, errors bigint
) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  today date := (statement_timestamp() AT TIME ZONE 'UTC')::date;
  stamp timestamptz := ((d+1)::timestamp AT TIME ZONE 'UTC') - interval '1 millisecond';
BEGIN
  IF d IS NULL OR d NOT BETWEEN today-89 AND today-1
     OR rest IS NULL OR realtime IS NULL OR errors IS NULL
     OR least(rest,realtime,errors)<0 THEN
    RAISE EXCEPTION 'Invalid daily request sample' USING ERRCODE='22023';
  END IF;
  WITH samples(metric,value) AS (
    VALUES ('rest_requests',rest),('realtime_requests',realtime),('errors_5xx',errors)
  ), saved AS (
    INSERT INTO system_health_private.daily_history AS h(metric,sample_day,measured_at,value)
    SELECT metric,d,stamp,value FROM samples
    ON CONFLICT(metric,sample_day) DO UPDATE SET value=excluded.value,measured_at=excluded.measured_at
    WHERE h.value IS DISTINCT FROM excluded.value OR h.measured_at<>excluded.measured_at
    RETURNING metric
  )
  INSERT INTO system_health_private.observations AS o(metric,measured_at,value)
  SELECT metric,stamp,value FROM samples
  ON CONFLICT(metric) DO UPDATE SET measured_at=excluded.measured_at,value=excluded.value,
    quota=NULL,reset_at=NULL,event_at=NULL
  WHERE o.measured_at<excluded.measured_at
    OR (o.measured_at=excluded.measured_at AND o.value IS DISTINCT FROM excluded.value);
END $$;
REVOKE ALL ON FUNCTION system_health_private.record_request_day(date,bigint,bigint,bigint)
  FROM PUBLIC,anon,authenticated;
COMMIT;
