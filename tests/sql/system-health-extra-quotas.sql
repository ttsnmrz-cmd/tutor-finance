BEGIN;
INSERT INTO system_health_private.observations(metric,measured_at,value,quota,reset_at)
VALUES ('log_query',statement_timestamp()-interval '1 day',100,1000,statement_timestamp()+interval '10 days'),
('realtime_peak_connections',statement_timestamp()-interval '1 day',11,200,statement_timestamp()+interval '10 days'),
('monthly_active_users',statement_timestamp()-interval '1 day',14,50000,statement_timestamp()+interval '10 days');
UPDATE system_health_private.observations SET measured_at=statement_timestamp(),value=150 WHERE metric='log_query';
DO $$
BEGIN
 IF (SELECT count(*) FROM system_health_private.daily_history WHERE metric IN ('log_query','realtime_peak_connections','monthly_active_users'))<>4 THEN RAISE EXCEPTION 'New metrics not archived'; END IF;
 IF (SELECT max(value) FROM system_health_private.daily_history WHERE metric='log_query')<>150 THEN RAISE EXCEPTION 'Latest log query missing'; END IF;
 IF has_table_privilege('authenticated','system_health_private.daily_history','SELECT') THEN RAISE EXCEPTION 'History table exposed'; END IF;
END $$;
ROLLBACK;
