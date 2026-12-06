BEGIN;
-- Expand existing metric allowlists; preserve all rows and permissions.
ALTER TABLE system_health_private.observations DROP CONSTRAINT observations_metric_check;
ALTER TABLE system_health_private.observations ADD CONSTRAINT observations_metric_check CHECK (metric IN ('database_billing','storage_billing','egress_uncached','egress_cached','logs_ingest','edge_invocations','realtime_messages','rest_requests','realtime_requests','errors_5xx','backup_database','backup_weekly','backup_restore','fair_use','log_query','realtime_peak_connections','monthly_active_users'));
ALTER TABLE system_health_private.daily_history DROP CONSTRAINT daily_history_metric_check;
ALTER TABLE system_health_private.daily_history ADD CONSTRAINT daily_history_metric_check CHECK (metric IN ('database_bytes','storage_bytes','database_billing','storage_billing','egress_uncached','egress_cached','logs_ingest','edge_invocations','realtime_messages','log_query','realtime_peak_connections','monthly_active_users'));
CREATE OR REPLACE FUNCTION system_health_private.store_daily_sample(
    p_metric text,p_measured_at timestamptz,p_value numeric,p_quota numeric,p_reset_at timestamptz
) RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF p_value IS NULL OR p_measured_at IS NULL
       OR p_measured_at > statement_timestamp()
       OR (p_measured_at AT TIME ZONE 'UTC')::date < (statement_timestamp() AT TIME ZONE 'UTC')::date - 89
       OR p_metric NOT IN ('database_bytes','storage_bytes','database_billing','storage_billing',
         'egress_uncached','egress_cached','logs_ingest','edge_invocations','realtime_messages','log_query','realtime_peak_connections','monthly_active_users')
    THEN RETURN; END IF;
    INSERT INTO system_health_private.daily_history AS h
      (metric,sample_day,measured_at,value,quota,reset_at)
    VALUES (p_metric,(p_measured_at AT TIME ZONE 'UTC')::date,p_measured_at,p_value,p_quota,p_reset_at)
    ON CONFLICT (metric,sample_day) DO UPDATE SET
      measured_at=excluded.measured_at,value=excluded.value,quota=excluded.quota,reset_at=excluded.reset_at
    WHERE excluded.measured_at >= h.measured_at
      AND (excluded.measured_at,excluded.value,excluded.quota,excluded.reset_at)
      IS DISTINCT FROM (h.measured_at,h.value,h.quota,h.reset_at);
END;
$$;
REVOKE ALL ON FUNCTION system_health_private.store_daily_sample(text,timestamptz,numeric,numeric,timestamptz) FROM PUBLIC,anon,authenticated;


COMMIT;
