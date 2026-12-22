-- Install after request_day and collector_status. Schedule separately after validation.
BEGIN;
CREATE EXTENSION IF NOT EXISTS http WITH SCHEMA extensions;

CREATE FUNCTION system_health_private.management_get(path text, token text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  response extensions.http_response;
BEGIN
  -- The only callers are operator-owned collection functions with fixed paths.
  IF path !~ '^/v[12]/' OR token IS NULL OR token !~ '^[A-Za-z0-9_-]+$' THEN
    RAISE EXCEPTION 'config' USING ERRCODE='PP001';
  END IF;
  PERFORM set_config('http.curlopt_connecttimeout_ms','2000',true);
  PERFORM set_config('http.curlopt_timeout_ms','12000',true);
  PERFORM set_config('http.curlopt_ssl_verifypeer','1',true);
  PERFORM set_config('http.curlopt_ssl_verifyhost','2',true);
  SELECT * INTO response FROM extensions.http(ROW(
    'GET', 'https://api.supabase.com'||path,
    ARRAY[extensions.http_header('Authorization','Bearer '||token)],
    NULL, NULL
  )::extensions.http_request);
  CASE
    WHEN response.status IN (401,403) THEN RAISE EXCEPTION 'access' USING ERRCODE='PP001';
    WHEN response.status=429 THEN RAISE EXCEPTION 'limit' USING ERRCODE='PP001';
    WHEN response.status<>200 OR response.status IS NULL THEN RAISE EXCEPTION 'api' USING ERRCODE='PP001';
    ELSE RETURN response.content::jsonb;
  END CASE;
EXCEPTION WHEN SQLSTATE 'PP001' THEN RAISE;
WHEN OTHERS THEN RAISE EXCEPTION 'api' USING ERRCODE='PP001';
END;
$$;

CREATE FUNCTION system_health_private.management_count(field jsonb)
RETURNS bigint LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN field #>> '{}' ~ '^[0-9]{1,16}$'
              THEN (field #>> '{}')::bigint END
$$;

CREATE FUNCTION system_health_private.collect_management_requests(project_ref text, token text, sample_day date)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  query text := $query$
SELECT count() AS total,
  countIf(notEmpty(log_attributes['request.path'])) AS paths,
  countIf(toUInt16OrNull(log_attributes['response.status_code']) BETWEEN 100 AND 599) AS statuses,
  countIf(startsWith(log_attributes['request.path'], '/rest/v1/')) AS rest,
  countIf(startsWith(log_attributes['request.path'], '/realtime/v1/')) AS realtime,
  countIf(toUInt16OrNull(log_attributes['response.status_code']) BETWEEN 500 AND 599) AS errors
FROM logs WHERE source = 'edge_logs'
  AND timestamp >= toDateTime64('%1$s 00:00:00', 6, 'UTC')
  AND timestamp < toDateTime64('%2$s 00:00:00', 6, 'UTC')
$query$;
  result jsonb;
  sample jsonb;
  total bigint;
  rest bigint;
  realtime bigint;
  errors bigint;
BEGIN
  result := system_health_private.management_get(
    '/v1/projects/'||project_ref||'/analytics/endpoints/logs?'||
    extensions.urlencode(jsonb_build_object(
      'iso_timestamp_start',to_char(sample_day,'YYYY-MM-DD')||'T00:00:00Z',
      'iso_timestamp_end',to_char(sample_day+1,'YYYY-MM-DD')||'T00:00:00Z',
      'sql',format(query,to_char(sample_day,'YYYY-MM-DD'),to_char(sample_day+1,'YYYY-MM-DD'))
    )),token);
  IF result->'error' NOT IN ('null'::jsonb) OR jsonb_typeof(result->'result') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'schema' USING ERRCODE='PP001';
  END IF;
  IF jsonb_array_length(result->'result')<>1 THEN RAISE EXCEPTION 'schema' USING ERRCODE='PP001'; END IF;
  sample := result->'result'->0;
  total := system_health_private.management_count(sample->'total');
  rest := system_health_private.management_count(sample->'rest');
  realtime := system_health_private.management_count(sample->'realtime');
  errors := system_health_private.management_count(sample->'errors');
  IF total IS NULL OR total=0 OR total IS DISTINCT FROM system_health_private.management_count(sample->'paths')
    OR total IS DISTINCT FROM system_health_private.management_count(sample->'statuses')
    OR rest IS NULL OR realtime IS NULL OR errors IS NULL OR rest+realtime>total OR errors>total THEN
    RAISE EXCEPTION 'schema' USING ERRCODE='PP001';
  END IF;
  PERFORM system_health_private.record_request_day(sample_day,rest,realtime,errors);
END;
$$;

CREATE FUNCTION system_health_private.collect_management_usage(org_slug text, token text, at_time timestamptz)
RETURNS text LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  root text := '/v2/organizations/'||org_slug;
  bill jsonb;
  cycle_start timestamptz;
  cycle_end timestamptz;
  sample_at timestamptz := date_trunc('hour',at_time,'UTC');
  meter record;
  response jsonb;
  attrs jsonb;
  sample record;
  amount bigint;
  allowance bigint;
  failure text;
  query text;
BEGIN
  bill := system_health_private.management_get(root||'/billing/subscription',token)->'data'->'attributes';
  cycle_start := (bill->'billing_cycle'->>'start')::timestamptz;
  cycle_end := (bill->'billing_cycle'->>'end')::timestamptz;
  IF cycle_start IS NULL OR cycle_end IS NULL OR cycle_start>=sample_at OR cycle_end<=at_time
    OR cycle_start<>date_trunc('hour',cycle_start,'UTC') OR sample_at-cycle_start>interval '60 days' THEN
    RAISE EXCEPTION 'cycle' USING ERRCODE='PP001';
  END IF;
  query := extensions.urlencode(jsonb_build_object(
    'start_at',to_char(cycle_start AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'end_at',to_char(sample_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')));
  FOR meter IN SELECT * FROM (VALUES
    ('egress','sum'),('logs_ingested','sum'),('logs_queried','sum'),('function_invocations','sum'),
    ('realtime_messages','sum'),('realtime_peak_connections','max'),('monthly_active_users','last')
  ) AS m(id,aggregation) LOOP
    BEGIN
      response := system_health_private.management_get(root||'/usage/meters/'||meter.id||'?'||query,token)->'data';
      attrs := response->'attributes';
      IF response->>'id' IS DISTINCT FROM meter.id OR attrs->>'aggregation' IS DISTINCT FROM meter.aggregation
        OR (attrs->>'start_at')::timestamptz IS DISTINCT FROM cycle_start
        OR (attrs->>'end_at')::timestamptz IS DISTINCT FROM sample_at THEN
        RAISE EXCEPTION 'schema' USING ERRCODE='PP001';
      END IF;
      FOR sample IN SELECT * FROM (VALUES
        ('egress','cached','egress_cached'),('egress','uncached','egress_uncached'),
        ('logs_ingested',NULL,'logs_ingest'),('logs_queried',NULL,'log_query'),
        ('function_invocations',NULL,'edge_invocations'),('realtime_messages',NULL,'realtime_messages'),
        ('realtime_peak_connections',NULL,'realtime_peak_connections'),('monthly_active_users','platform','monthly_active_users')
      ) AS m(id,variant,metric) WHERE m.id=meter.id LOOP
        IF sample.variant IS NULL THEN
          amount := system_health_private.management_count(attrs->'summary'->'quantity');
        ELSE
          SELECT CASE WHEN count(*)=1 THEN max(system_health_private.management_count(v->'quantity')) END
          INTO amount FROM jsonb_array_elements(attrs->'summary'->'variants') AS v
          WHERE v->>'variant'=sample.variant;
        END IF;
        IF amount IS NULL THEN failure := coalesce(failure,'schema'); CONTINUE; END IF;
        SELECT CASE WHEN count(*)=1 THEN max(system_health_private.management_count(r->'included'->'quantity')) END
        INTO allowance FROM jsonb_array_elements(bill->'rates') AS r
        WHERE r->>'meter'=meter.id AND r->>'variant' IS NOT DISTINCT FROM sample.variant
          AND r->'included'->>'scope'='organization'
          AND (r->>'effective_to' IS NULL OR (r->>'effective_to')::timestamptz>=cycle_end);
        INSERT INTO system_health_private.observations AS o(metric,measured_at,value,quota,reset_at)
        VALUES (sample.metric,sample_at,amount,nullif(allowance,0),cycle_end)
        ON CONFLICT(metric) DO UPDATE SET measured_at=excluded.measured_at,value=excluded.value,
          quota=excluded.quota,reset_at=excluded.reset_at
        WHERE o.measured_at<=excluded.measured_at;
      END LOOP;
    EXCEPTION WHEN SQLSTATE 'PP001' THEN
      failure := SQLERRM;
      EXIT WHEN failure<>'schema';
    WHEN invalid_datetime_format OR invalid_parameter_value THEN
      failure := 'schema';
    END;
  END LOOP;
  RETURN failure;
END;
$$;

CREATE FUNCTION system_health_private.collect_management(project_ref text, org_slug text)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  ran_at timestamptz := clock_timestamp();
  token text;
  stream text;
  failure text;
BEGIN
  IF NOT pg_try_advisory_xact_lock(416,299) THEN RETURN; END IF;
  SELECT decrypted_secret INTO token FROM vault.decrypted_secrets WHERE name='pp416_management_read';
  FOREACH stream IN ARRAY ARRAY['requests','usage'] LOOP
    failure := NULL;
    BEGIN
      IF token IS NULL OR project_ref !~ '^[a-z0-9]{20}$' OR org_slug !~ '^[a-z0-9-]{1,63}$'
        OR project_ref IS NULL OR org_slug IS NULL THEN RAISE EXCEPTION 'config' USING ERRCODE='PP001'; END IF;
      IF stream='requests' THEN
        PERFORM system_health_private.collect_management_requests(project_ref,token,(ran_at AT TIME ZONE 'UTC')::date-1);
      ELSE
        failure := system_health_private.collect_management_usage(org_slug,token,ran_at);
      END IF;
    EXCEPTION WHEN SQLSTATE 'PP001' THEN failure := SQLERRM;
    WHEN invalid_datetime_format OR invalid_parameter_value THEN failure := 'schema';
    WHEN OTHERS THEN failure := 'api';
    END;
    UPDATE system_health_private.collector_status
    SET attempted_at=ran_at, succeeded_at=CASE WHEN failure IS NULL THEN ran_at ELSE succeeded_at END,
      error_code=failure
    WHERE source=stream;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION system_health_private.management_get(text,text),
  system_health_private.management_count(jsonb),
  system_health_private.collect_management_requests(text,text,date),
  system_health_private.collect_management_usage(text,text,timestamptz),
  system_health_private.collect_management(text,text)
FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
