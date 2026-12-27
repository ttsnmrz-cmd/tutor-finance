-- PP149 staging delivery. Requires pg_net, pg_cron and Supabase Vault.
-- Configure pp149_video_endpoint and pp149_video_cleanup_secret in Vault first.
BEGIN;

CREATE FUNCTION pp149_video.request_cleanup(p_name text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  endpoint text;
  credential text;
BEGIN
  SELECT decrypted_secret INTO endpoint FROM vault.decrypted_secrets WHERE name='pp149_video_endpoint';
  SELECT decrypted_secret INTO credential FROM vault.decrypted_secrets WHERE name='pp149_video_cleanup_secret';
  IF endpoint ~ '^https://[a-z]{20}[.]supabase[.]co/functions/v1/classroom-video$' AND credential IS NOT NULL THEN
    PERFORM net.http_post(url=>endpoint, headers=>jsonb_build_object(
      'Content-Type','application/json','X-PP149-Cleanup',credential
    ), body=>jsonb_strip_nulls(jsonb_build_object('action','cleanup','name',p_name)), timeout_milliseconds=>20000);
  END IF;
END $$;

CREATE FUNCTION pp149_video.session_ended()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  room_name text;
BEGIN
  SELECT name INTO room_name FROM pp149_video.rooms WHERE session_id=OLD.id AND url IS NOT NULL AND closed_at IS NULL;
  IF room_name IS NOT NULL THEN PERFORM pp149_video.request_cleanup(room_name); END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- The periodic worker retries committed terminal sessions.
  RAISE WARNING 'PP149 immediate cleanup dispatch failed (%)', SQLSTATE;
  RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION pp149_video.request_cleanup(text), pp149_video.session_ended()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER pp149_video_session_ended
AFTER UPDATE OF status, ended_at ON public.live_sessions FOR EACH ROW
WHEN (OLD.status='active' AND (NEW.status IS DISTINCT FROM 'active' OR NEW.ended_at IS NOT NULL))
EXECUTE FUNCTION pp149_video.session_ended();

SELECT cron.schedule('pp149-classroom-video-cleanup','* * * * *',
  'SELECT pp149_video.request_cleanup() WHERE EXISTS (SELECT 1 FROM public.pp149_video_due())');
COMMIT;
