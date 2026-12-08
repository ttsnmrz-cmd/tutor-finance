BEGIN;
-- Admin-only bounded reads of existing observations/history; no resource scans, writes or new schedules.
CREATE OR REPLACE FUNCTION public.get_platform_health_sidebar()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE observations jsonb; history jsonb;
BEGIN
  IF public.platform_admin_is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501';
  END IF;
  SELECT coalesce(jsonb_object_agg(metric,jsonb_build_object(
    'measured_at',measured_at,'value',value,'quota',quota,'reset_at',reset_at,'event_at',event_at
  )),'{}'::jsonb) INTO observations FROM system_health_private.observations;
  SELECT coalesce(jsonb_object_agg(metric,points),'{}'::jsonb) INTO history
  FROM (
    SELECT metric,jsonb_agg(jsonb_build_object('measured_at',measured_at,'value',value,'quota',quota,'reset_at',reset_at) ORDER BY measured_at) AS points
    FROM system_health_private.daily_history
    WHERE sample_day >= (statement_timestamp() AT TIME ZONE 'UTC')::date - 15
      AND measured_at <= statement_timestamp()
    GROUP BY metric
  ) grouped;
  RETURN jsonb_build_object('observations',observations,'daily_history',history);
END;
$$;
REVOKE ALL ON FUNCTION public.get_platform_health_sidebar() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_platform_health_sidebar() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
