BEGIN;

CREATE SCHEMA IF NOT EXISTS system_health_private;
REVOKE ALL ON SCHEMA system_health_private FROM PUBLIC, anon, authenticated;

-- Only the platform operator can load a snapshot. No new login or writer is granted.
CREATE TABLE system_health_private.observations (
    metric text PRIMARY KEY CHECK (metric IN (
        'database_billing', 'storage_billing', 'egress_uncached', 'egress_cached', 'logs_ingest', 'edge_invocations',
        'realtime_messages', 'rest_requests', 'realtime_requests', 'errors_5xx',
        'backup_database', 'backup_weekly', 'backup_restore', 'fair_use'
    )),
    measured_at timestamptz NOT NULL,
    value numeric CHECK (value >= 0),
    quota numeric CHECK (quota > 0),
    reset_at timestamptz,
    event_at timestamptz
);
ALTER TABLE system_health_private.observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE system_health_private.observations FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.get_platform_system_health()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    object_bytes numeric;
    object_count bigint;
    sized_count bigint;
BEGIN
    IF public.platform_admin_is_admin() IS NOT TRUE THEN
        RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
    END IF;

    SELECT count(*),
           count(*) FILTER (WHERE metadata->>'size' ~ '^[0-9]{1,18}$'),
           sum(CASE WHEN metadata->>'size' ~ '^[0-9]{1,18}$'
                    THEN (metadata->>'size')::numeric END)
      INTO object_count, sized_count, object_bytes
      FROM storage.objects;

    RETURN jsonb_build_object(
        'measured_at', statement_timestamp(),
        'database_bytes', pg_database_size(current_database()),
        'storage_bytes', CASE WHEN object_count=sized_count THEN coalesce(object_bytes, 0) END,
        'storage_objects', object_count,
        'storage_sized_objects', sized_count,
        'observations', coalesce((
            SELECT jsonb_object_agg(metric, jsonb_build_object(
                'measured_at', measured_at, 'value', value, 'quota', quota,
                'reset_at', reset_at, 'event_at', event_at
            ))
            FROM system_health_private.observations
        ), '{}'::jsonb)
    );
END;
$$;
REVOKE ALL ON FUNCTION public.get_platform_system_health() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_platform_system_health() TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
