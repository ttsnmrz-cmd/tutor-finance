-- Apply after the frontend consumes the bounded signer. Keep separate from
-- the core migration so old browser tabs can be drained before this gate.
BEGIN;
DO $$
BEGIN
 IF to_regprocedure('storage.allow_any_operation(text[])') IS NULL THEN
  RAISE EXCEPTION 'Storage signing requires operation-aware policies';
 END IF;
END $$;
CREATE POLICY pp_bounded_classroom_signing ON storage.objects AS RESTRICTIVE
 FOR SELECT TO anon,authenticated
 USING (
  bucket_id NOT IN ('classroom-images','classroom-media')
  OR NOT storage.allow_any_operation(ARRAY['object.sign','object.sign_many','render.image_sign'])
 );
-- The legacy media policy permits anon SELECT across classroom-media.
-- Student media is now delivered by the session-authorized Edge signer.
CREATE POLICY pp_no_anonymous_classroom_direct_read ON storage.objects AS RESTRICTIVE
 FOR SELECT TO anon
 USING (bucket_id NOT IN ('classroom-images','classroom-media'));
COMMIT;
