-- #403: staging scheduler transport. Does not install a recurring job.
-- No long-lived secret leaves Vault or the Edge environment. Tokens are random,
-- short lived, stored hashed, and consumed once before a worker can claim.
BEGIN;
REVOKE ALL ON TABLE net.http_request_queue FROM PUBLIC,anon,authenticated;
CREATE TABLE google_calendar_private.worker_dispatch (
 request_id bigint PRIMARY KEY,
 token_hash bytea NOT NULL UNIQUE,
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 consumed_at timestamptz
);
ALTER TABLE google_calendar_private.worker_dispatch ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON google_calendar_private.worker_dispatch FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.pp_google_calendar_worker_authorize(p_token text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $auth$
BEGIN
 IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 UPDATE google_calendar_private.worker_dispatch SET consumed_at=clock_timestamp()
 WHERE token_hash=extensions.digest(p_token,'sha256') AND consumed_at IS NULL AND expires_at>clock_timestamp();
 RETURN FOUND;
END $auth$;
REVOKE ALL ON FUNCTION public.pp_google_calendar_worker_authorize(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pp_google_calendar_worker_authorize(text) TO service_role;
CREATE FUNCTION google_calendar_private.dispatch_worker(p_project_url text)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $dispatch$
DECLARE token text; rid bigint; ts timestamptz:=clock_timestamp();
BEGIN
 IF p_project_url IS NULL OR p_project_url !~ '^https://[a-z0-9]{20}[.]supabase[.]co$' THEN RAISE EXCEPTION 'Invalid project URL'; END IF;
 -- Fail closed on hosted pg_net queue grants. Never place a token in a public queue.
 IF has_table_privilege('anon','net.http_request_queue','SELECT') OR has_table_privilege('authenticated','net.http_request_queue','SELECT') THEN RAISE EXCEPTION 'Unsafe pg_net queue grants'; END IF;
 -- Cron tick may overlap an operator invocation. Serialize dispatch only;
 -- the independently held teacher lease protects the actual work.
 IF NOT pg_try_advisory_xact_lock(403,20261210) THEN RETURN NULL; END IF;
 DELETE FROM google_calendar_private.worker_dispatch WHERE issued_at<ts-interval '1 day';
 IF EXISTS(SELECT 1 FROM google_calendar_private.worker_dispatch WHERE consumed_at IS NULL AND expires_at>ts) THEN RETURN NULL; END IF;
 IF NOT EXISTS(
  SELECT 1 FROM google_calendar_private.teacher_calendar_mode t
  LEFT JOIN google_calendar_private.worker_state w ON w.teacher_id=t.teacher_id
  WHERE t.mode='google' AND t.setup='active' AND t.health IN ('ready','unavailable')
  AND EXISTS(SELECT 1 FROM google_calendar_private.oauth_grants g JOIN google_calendar_private.connections c ON c.teacher_id=g.teacher_id AND c.google_subject=g.google_subject WHERE g.teacher_id=t.teacher_id AND c.id=t.connection_id)
  AND NOT EXISTS(SELECT 1 FROM public.platform_teacher_controls c WHERE c.teacher_id=t.teacher_id AND (c.access_status='blocked' OR (c.access_status='paused' AND (c.pause_until IS NULL OR c.pause_until>ts))))
  AND (w.teacher_id IS NULL OR (w.lease_until IS NULL OR w.lease_until<=ts) AND (w.connection_id<>t.connection_id OR w.next_run_at<=ts))
 ) THEN RETURN NULL; END IF;
 token:=encode(extensions.gen_random_bytes(32),'hex');
 rid:=net.http_post(url:=p_project_url||'/functions/v1/google-calendar-worker',body:='{}'::jsonb,
 headers:=jsonb_build_object('Content-Type','application/json','X-Calendar-Worker-Token',token),timeout_milliseconds:=50000);
 INSERT INTO google_calendar_private.worker_dispatch(request_id,token_hash,issued_at,expires_at)
 VALUES(rid,extensions.digest(token,'sha256'),ts,ts+interval '90 seconds');
 RETURN rid;
END $dispatch$;
REVOKE ALL ON FUNCTION google_calendar_private.dispatch_worker(text) FROM PUBLIC,anon,authenticated;
COMMIT;
