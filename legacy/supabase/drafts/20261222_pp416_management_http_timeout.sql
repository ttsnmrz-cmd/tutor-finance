-- Use pgsql-http setters so the options apply on a fresh worker connection.
BEGIN;
CREATE OR REPLACE FUNCTION system_health_private.management_get(path text, token text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  response extensions.http_response;
BEGIN
  -- The only callers are operator-owned collection functions with fixed paths.
  IF path !~ '^/v[12]/' OR token IS NULL OR token !~ '^[A-Za-z0-9_-]+$' THEN
    RAISE EXCEPTION 'config' USING ERRCODE='PP001';
  END IF;
  PERFORM extensions.http_set_curlopt('CURLOPT_CONNECTTIMEOUT_MS','2000');
  PERFORM extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS','12000');
  PERFORM extensions.http_set_curlopt('CURLOPT_SSL_VERIFYPEER','1');
  PERFORM extensions.http_set_curlopt('CURLOPT_SSL_VERIFYHOST','2');
  SELECT * INTO response FROM extensions.http(ROW(
    'GET', 'https://api.supabase.com'||path,
    ARRAY[extensions.http_header('Authorization','Bearer '||token)],
    NULL, NULL
  )::extensions.http_request);
  CASE
    WHEN response.status IN (401,403) THEN RAISE EXCEPTION 'access' USING ERRCODE='PP001';
    WHEN response.status=429 THEN RAISE EXCEPTION 'limit' USING ERRCODE='PP001';
    WHEN response.status<>200 OR response.status IS NULL THEN RAISE EXCEPTION 'api' USING ERRCODE='PP001';
    ELSE RETURN response.content::jsonb;
  END CASE;
EXCEPTION WHEN SQLSTATE 'PP001' THEN RAISE;
WHEN OTHERS THEN RAISE EXCEPTION 'api' USING ERRCODE='PP001';
END;
$$;
COMMIT;
