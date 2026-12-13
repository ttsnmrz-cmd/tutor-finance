-- Access rollback. Keep revision history, projection, retired-ID fences and receipts.
BEGIN;
SET LOCAL lock_timeout='3s';
REVOKE EXECUTE ON FUNCTION public.save_live_material_revision(uuid,uuid,integer,integer,jsonb,uuid),
 public.get_live_revision_context(uuid,uuid) FROM PUBLIC,anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
