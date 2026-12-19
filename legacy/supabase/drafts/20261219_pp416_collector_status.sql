-- After history and request_day. Reuse the existing admin-only reader and its grants.
BEGIN;
CREATE TABLE system_health_private.collector_status (
  source text PRIMARY KEY CHECK (source IN ('usage','requests')),
  attempted_at timestamptz,
  succeeded_at timestamptz,
  error_code text CHECK (error_code IN ('access','limit','schema','cycle','config','api'))
);
ALTER TABLE system_health_private.collector_status ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON system_health_private.collector_status FROM PUBLIC,anon,authenticated;
INSERT INTO system_health_private.collector_status(source) VALUES ('usage'),('requests');

CREATE OR REPLACE FUNCTION public.get_platform_system_health_with_history()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE result jsonb; history jsonb;
BEGIN
    IF public.platform_admin_is_admin() IS NOT TRUE THEN
      RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501';
    END IF;
    result := public.get_platform_system_health();
    SELECT coalesce(jsonb_object_agg(metric,points),'{}'::jsonb) INTO history
    FROM (
      SELECT metric,jsonb_agg(jsonb_build_object(
        'measured_at',measured_at,'value',value,'quota',quota,'reset_at',reset_at
      ) ORDER BY measured_at) AS points
      FROM system_health_private.daily_history
      WHERE sample_day >= (statement_timestamp() AT TIME ZONE 'UTC')::date - 89
        AND measured_at <= statement_timestamp()
      GROUP BY metric
    ) grouped;
    RETURN result || jsonb_build_object('daily_history',history,
      'collectors',(SELECT jsonb_object_agg(source,jsonb_build_object(
        'attempted_at',attempted_at,'succeeded_at',succeeded_at,'error_code',error_code))
        FROM system_health_private.collector_status));
END;
$$;
COMMIT;
