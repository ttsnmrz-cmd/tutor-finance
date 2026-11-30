-- Functional rollback for this release. Keep snapshot-capable readers and progress
-- RPCs so completed lessons remain readable. Roll back the Classroom bundle
-- to the verified snapshot-capable build only. Never use the pre-snapshot bundle
-- as the only path to saved lessons.
BEGIN;
REVOKE EXECUTE ON FUNCTION public.finish_calendar_live_session(uuid,uuid,jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.acknowledge_snapshot_finish(uuid,uuid,uuid,bigint,uuid) FROM anon,authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
