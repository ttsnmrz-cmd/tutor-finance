-- #403: direct TLS scheduler, avoids pg_net shared queue entirely.
-- Apply after worker and scheduler transport drafts. No recurring job installed.
BEGIN;
CREATE EXTENSION IF NOT EXISTS http WITH SCHEMA extensions;
CREATE SEQUENCE google_calendar_private.worker_dispatch_seq;
REVOKE ALL ON SEQUENCE google_calendar_private.worker_dispatch_seq FROM PUBLIC,anon,authenticated;
ALTER TABLE google_calendar_private.worker_dispatch ADD COLUMN http_status integer, ADD COLUMN finished_at timestamptz;
-- This generates the key in Postgres. Never return decrypted_secret to a client.
SELECT vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'pp_google_calendar_worker_signing_v1','Google Calendar scheduler HMAC')
WHERE NOT EXISTS(SELECT 1 FROM vault.secrets WHERE name='pp_google_calendar_worker_signing_v1');
CREATE OR REPLACE FUNCTION public.pp_google_calendar_worker_authorize(p_token text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $auth$
DECLARE issued timestamptz; ts timestamptz:=clock_timestamp(); payload text; signing_key text; expected bytea;
BEGIN
 IF p_token IS NULL OR p_token !~ '^[0-9]{10}[.][0-9a-f]{64}[.][0-9a-f]{64}$' THEN RETURN false; END IF;
 issued:=to_timestamp(split_part(p_token,'.',1)::bigint);
 IF issued>ts+interval '5 seconds' OR issued<=ts-interval '90 seconds' THEN RETURN false; END IF;
 SELECT decrypted_secret INTO STRICT signing_key FROM vault.decrypted_secrets WHERE name='pp_google_calendar_worker_signing_v1';
 payload:=split_part(p_token,'.',1)||'.'||split_part(p_token,'.',2);
 expected:=extensions.hmac(payload,signing_key,'sha256');
 IF extensions.digest(expected,'sha256')<>extensions.digest(decode(split_part(p_token,'.',3),'hex'),'sha256') THEN RETURN false; END IF;
 INSERT INTO google_calendar_private.worker_dispatch(request_id,token_hash,issued_at,expires_at,consumed_at)
 VALUES(nextval('google_calendar_private.worker_dispatch_seq'),extensions.digest(p_token,'sha256'),issued,issued+interval '90 seconds',ts)
 ON CONFLICT(token_hash) DO NOTHING;
 RETURN FOUND;
END $auth$;
REVOKE ALL ON FUNCTION public.pp_google_calendar_worker_authorize(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pp_google_calendar_worker_authorize(text) TO service_role;
CREATE OR REPLACE FUNCTION google_calendar_private.dispatch_worker(p_project_url text)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $dispatch$
DECLARE token text; payload text; signing_key text; rid bigint; ts timestamptz:=clock_timestamp(); code integer;
BEGIN
 IF p_project_url IS NULL OR p_project_url !~ '^https://[a-z0-9]{20}[.]supabase[.]co$' THEN RAISE EXCEPTION 'Invalid project URL'; END IF;
 IF NOT pg_try_advisory_xact_lock(403,20261210) THEN RETURN NULL; END IF;
 DELETE FROM google_calendar_private.worker_dispatch WHERE issued_at<ts-interval '1 day';
 IF NOT EXISTS(
  SELECT 1 FROM google_calendar_private.teacher_calendar_mode t
  LEFT JOIN google_calendar_private.worker_state w ON w.teacher_id=t.teacher_id
  WHERE t.mode='google' AND t.setup='active' AND t.health IN ('ready','unavailable')
  AND EXISTS(SELECT 1 FROM google_calendar_private.oauth_grants g JOIN google_calendar_private.connections c ON c.teacher_id=g.teacher_id AND c.google_subject=g.google_subject WHERE g.teacher_id=t.teacher_id AND c.id=t.connection_id)
  AND NOT EXISTS(SELECT 1 FROM public.platform_teacher_controls c WHERE c.teacher_id=t.teacher_id AND (c.access_status='blocked' OR (c.access_status='paused' AND (c.pause_until IS NULL OR c.pause_until>ts))))
  AND (w.teacher_id IS NULL OR (w.lease_until IS NULL OR w.lease_until<=ts) AND (w.connection_id<>t.connection_id OR w.next_run_at<=ts))
 ) THEN RETURN NULL; END IF;
 SELECT decrypted_secret INTO STRICT signing_key FROM vault.decrypted_secrets WHERE name='pp_google_calendar_worker_signing_v1';
 payload:=floor(extract(epoch FROM ts))::bigint::text||'.'||encode(extensions.gen_random_bytes(32),'hex');
 token:=payload||'.'||encode(extensions.hmac(payload,signing_key,'sha256'),'hex');
 -- No teacher/lease row locks or uncommitted token records across the network.
 -- The Edge validates a signature and commits its replay guard independently.
 BEGIN
  PERFORM extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS','45000');
  PERFORM extensions.http_set_curlopt('CURLOPT_CONNECTTIMEOUT_MS','5000');
  PERFORM extensions.http_set_curlopt('CURLOPT_SSL_VERIFYPEER','1');
  PERFORM extensions.http_set_curlopt('CURLOPT_SSL_VERIFYHOST','2');
  SELECT h.status INTO code FROM extensions.http(ROW('POST',p_project_url||'/functions/v1/google-calendar-worker',
   ARRAY[extensions.http_header('X-Calendar-Worker-Token',token)],'application/json','{}')::extensions.http_request) h;
  PERFORM extensions.http_reset_curlopt();
 EXCEPTION WHEN OTHERS THEN
  PERFORM extensions.http_reset_curlopt();
  RAISE EXCEPTION 'Calendar worker HTTPS request failed';
 END;
 IF code IS DISTINCT FROM 200 THEN RAISE EXCEPTION 'Calendar worker returned HTTP %',code; END IF;
 UPDATE google_calendar_private.worker_dispatch SET http_status=code,finished_at=clock_timestamp()
 WHERE token_hash=extensions.digest(token,'sha256') AND consumed_at IS NOT NULL RETURNING request_id INTO rid;
 IF NOT FOUND THEN RAISE EXCEPTION 'Calendar worker did not authenticate dispatch'; END IF;
 RETURN rid;
END $dispatch$;
REVOKE ALL ON FUNCTION google_calendar_private.dispatch_worker(text) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
