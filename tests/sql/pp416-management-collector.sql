-- Isolated staging fixture. Changes to the getter, observations and status roll back.
BEGIN;
CREATE OR REPLACE FUNCTION system_health_private.management_get(path text, token text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  hour_now timestamptz := date_trunc('hour',clock_timestamp(),'UTC');
  cycle_start timestamptz := hour_now-interval '2 days';
  meter text := substring(path from '/meters/([a-z_]+)');
BEGIN
  IF token='test-denied' THEN RAISE EXCEPTION 'access' USING ERRCODE='PP001'; END IF;
  IF path LIKE '/v1/projects/%/analytics/endpoints/logs?%' THEN
    RETURN '{"result":[{"total":10,"paths":10,"statuses":10,"rest":8,"realtime":1,"errors":0}]}'::jsonb;
  END IF;
  IF path LIKE '%/billing/subscription' THEN
    RETURN jsonb_build_object('data',jsonb_build_object('attributes',jsonb_build_object(
      'billing_cycle',jsonb_build_object('start',cycle_start,'end',hour_now+interval '2 days'),
      'rates','[{"meter":"realtime_messages","variant":null,"included":{"scope":"organization","quantity":5000000}}]'::jsonb)));
  END IF;
  IF token='test-partial' AND meter='logs_queried' THEN RAISE EXCEPTION 'limit' USING ERRCODE='PP001'; END IF;
  RETURN jsonb_build_object('data',jsonb_build_object('id',meter,'attributes',jsonb_build_object(
    'start_at',cycle_start,'end_at',hour_now,
    'aggregation',CASE meter WHEN 'realtime_peak_connections' THEN 'max' WHEN 'monthly_active_users' THEN 'last' ELSE 'sum' END,
    'summary','{"quantity":42,"variants":[{"variant":"cached","quantity":9},{"variant":"uncached","quantity":2},{"variant":"platform","quantity":12}]}'::jsonb)));
END;
$$;

DO $$
DECLARE
  fixture_day date := (clock_timestamp() AT TIME ZONE 'UTC')::date-1;
  result text;
  role_name text;
BEGIN
  PERFORM system_health_private.collect_management_requests('abcdefghijklmnopqrst','test-key',fixture_day);
  IF (SELECT value FROM system_health_private.daily_history h WHERE metric='rest_requests' AND h.sample_day=fixture_day) IS DISTINCT FROM 8
     OR (SELECT value FROM system_health_private.daily_history h WHERE metric='errors_5xx' AND h.sample_day=fixture_day) IS DISTINCT FROM 0 THEN
    RAISE EXCEPTION 'Daily request totals missing';
  END IF;
  result := system_health_private.collect_management_usage('example','test-key',clock_timestamp());
  IF result IS NOT NULL OR (SELECT count(*) FROM system_health_private.observations WHERE
    (metric='realtime_messages' AND value=42 AND quota=5000000) OR
    (metric='egress_cached' AND value=9) OR (metric='monthly_active_users' AND value=12))<>3 THEN
    RAISE EXCEPTION 'Usage mapping or allowance wrong';
  END IF;
  result := system_health_private.collect_management_usage('example','test-partial',clock_timestamp());
  IF result IS DISTINCT FROM 'limit' OR
    (SELECT value FROM system_health_private.observations WHERE metric='log_query') IS DISTINCT FROM 42 THEN
    RAISE EXCEPTION 'Previous value changed on provider failure';
  END IF;
  BEGIN
    PERFORM system_health_private.collect_management_requests('abcdefghijklmnopqrst','test-denied',fixture_day);
    RAISE EXCEPTION 'Denied request was accepted';
  EXCEPTION WHEN SQLSTATE 'PP001' THEN
    IF SQLERRM<>'access' THEN RAISE; END IF;
  END;
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name='pp416_management_read') THEN
    PERFORM system_health_private.collect_management('abcdefghijklmnopqrst','example');
    IF (SELECT count(*) FROM system_health_private.collector_status WHERE error_code='config')<>2 THEN
      RAISE EXCEPTION 'Missing credential status';
    END IF;
  END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF has_function_privilege(role_name,'system_health_private.collect_management(text,text)','execute')
       OR has_function_privilege(role_name,'system_health_private.management_get(text,text)','execute') THEN
      RAISE EXCEPTION 'Unexpected client permission';
    END IF;
  END LOOP;
END;
$$;
ROLLBACK;
