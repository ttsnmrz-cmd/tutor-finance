-- Separate activation after coordinated frontend/backend rollout; no immediate UPDATE.
BEGIN;
SELECT cron.schedule('auto-finish-classroom-snapshots-every-minute','* * * * *','SELECT public.auto_finish_snapshot_sessions();');
COMMIT;