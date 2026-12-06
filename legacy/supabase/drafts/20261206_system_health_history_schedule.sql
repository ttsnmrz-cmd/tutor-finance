-- Run after verifying the history migration on the target project.
-- Existing pg_cron uses UTC; schedule is independent of the browser and Windows.
BEGIN;
SELECT cron.schedule('pp-system-health-daily','5 2 * * *',
  'SELECT system_health_private.capture_daily_resources()');
COMMIT;
