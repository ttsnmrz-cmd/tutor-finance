BEGIN;
-- Explicitly reviewed staging draft; not an applied migration.
CREATE FUNCTION public.record_verified_backup_health(p_database timestamptz, p_weekly timestamptz)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  changed integer;
  checked_at timestamptz := statement_timestamp();
BEGIN
  IF p_database IS NULL OR NOT isfinite(p_database)
     OR p_database > checked_at OR p_database < checked_at - interval '90 days'
     OR (p_weekly IS NOT NULL AND (NOT isfinite(p_weekly)
          OR p_weekly > p_database OR p_weekly < checked_at - interval '90 days')) THEN
    RAISE EXCEPTION 'Invalid backup timestamps' USING ERRCODE = '22023';
  END IF;
  INSERT INTO system_health_private.observations AS existing(metric, measured_at, event_at)
  SELECT v.metric, checked_at, v.event_at
    FROM (VALUES ('backup_database',p_database),('backup_weekly',p_weekly)) AS v(metric,event_at)
    WHERE v.event_at IS NOT NULL
  ON CONFLICT(metric) DO UPDATE SET
    event_at=EXCLUDED.event_at, measured_at=EXCLUDED.measured_at
    WHERE existing.event_at IS NULL OR existing.event_at < EXCLUDED.event_at;
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed;
END;
$$;
REVOKE ALL ON FUNCTION public.record_verified_backup_health(timestamptz,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_verified_backup_health(timestamptz,timestamptz) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
