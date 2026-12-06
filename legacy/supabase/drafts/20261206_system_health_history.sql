BEGIN;
-- Aggregate daily history. No client table privileges or external credential.
CREATE TABLE IF NOT EXISTS system_health_private.daily_history (
    metric text NOT NULL CHECK (metric IN (
      'database_bytes','storage_bytes','database_billing','storage_billing',
      'egress_uncached','egress_cached','logs_ingest','edge_invocations','realtime_messages'
    )),
    sample_day date NOT NULL,
    measured_at timestamptz NOT NULL,
    value numeric NOT NULL CHECK (value >= 0),
    quota numeric CHECK (quota > 0),
    reset_at timestamptz,
    PRIMARY KEY (metric,sample_day),
    CHECK (sample_day = (measured_at AT TIME ZONE 'UTC')::date)
);
ALTER TABLE system_health_private.daily_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE system_health_private.daily_history FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION system_health_private.store_daily_sample(
    p_metric text,p_measured_at timestamptz,p_value numeric,p_quota numeric,p_reset_at timestamptz
) RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF p_value IS NULL OR p_measured_at IS NULL
       OR p_measured_at > statement_timestamp()
       OR (p_measured_at AT TIME ZONE 'UTC')::date < (statement_timestamp() AT TIME ZONE 'UTC')::date - 89
       OR p_metric NOT IN ('database_bytes','storage_bytes','database_billing','storage_billing',
         'egress_uncached','egress_cached','logs_ingest','edge_invocations','realtime_messages')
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

CREATE OR REPLACE FUNCTION system_health_private.archive_observation()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF TG_OP='UPDATE' OR TG_OP='DELETE' THEN
      PERFORM system_health_private.store_daily_sample(OLD.metric,OLD.measured_at,OLD.value,OLD.quota,OLD.reset_at);
    END IF;
    IF TG_OP='INSERT' OR TG_OP='UPDATE' THEN
      PERFORM system_health_private.store_daily_sample(NEW.metric,NEW.measured_at,NEW.value,NEW.quota,NEW.reset_at);
      RETURN NEW;
    END IF;
    RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION system_health_private.archive_observation() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS pp_archive_observation ON system_health_private.observations;
CREATE TRIGGER pp_archive_observation AFTER INSERT OR UPDATE OR DELETE
ON system_health_private.observations FOR EACH ROW EXECUTE FUNCTION system_health_private.archive_observation();

CREATE OR REPLACE FUNCTION system_health_private.capture_daily_resources()
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    sampled_at timestamptz := statement_timestamp();
    total_objects bigint; sized_objects bigint; object_bytes numeric;
BEGIN
    PERFORM system_health_private.store_daily_sample('database_bytes',sampled_at,pg_database_size(current_database()),NULL,NULL);
    SELECT count(*), count(*) FILTER (WHERE metadata->>'size' ~ '^[0-9]{1,18}$'),
      sum(CASE WHEN metadata->>'size' ~ '^[0-9]{1,18}$' THEN (metadata->>'size')::numeric END)
    INTO total_objects,sized_objects,object_bytes FROM storage.objects;
    IF total_objects=sized_objects THEN
      PERFORM system_health_private.store_daily_sample('storage_bytes',sampled_at,coalesce(object_bytes,0),NULL,NULL);
    END IF;
    DELETE FROM system_health_private.daily_history WHERE sample_day < (sampled_at AT TIME ZONE 'UTC')::date - 89;
END;
$$;
REVOKE ALL ON FUNCTION system_health_private.capture_daily_resources() FROM PUBLIC,anon,authenticated;

-- Seed only real, existing observations at their original timestamps.
SELECT system_health_private.store_daily_sample(metric,measured_at,value,quota,reset_at)
FROM system_health_private.observations;
SELECT system_health_private.capture_daily_resources();

-- Preserve the existing read RPC and authorization. One combined request.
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
    RETURN result || jsonb_build_object('daily_history',history);
END;
$$;
REVOKE ALL ON FUNCTION public.get_platform_system_health_with_history() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_platform_system_health_with_history() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
