-- Review draft for #416 A3. This file does not create, change or start a cron job.
BEGIN;
CREATE SCHEMA pp416_registration_gate;
REVOKE ALL ON SCHEMA pp416_registration_gate FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION pp416_registration_gate.has_pending()
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.platform_registration_events
        WHERE telegram_notified_at IS NULL
    );
$$;
REVOKE ALL ON FUNCTION pp416_registration_gate.has_pending() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION pp416_registration_gate.dispatch(p_mode text, p_legacy_command text)
RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER
AS $$
DECLARE
    should_call boolean := true;
BEGIN
    IF p_mode IS NULL OR p_mode NOT IN ('legacy', 'shadow', 'enabled') THEN
        RAISE EXCEPTION 'Invalid dispatch mode';
    END IF;
    IF p_mode <> 'legacy' THEN
        BEGIN
            should_call := COALESCE(pp416_registration_gate.has_pending(), true);
        EXCEPTION WHEN OTHERS THEN
            should_call := true;
        END;
    END IF;
    IF p_mode <> 'shadow' AND should_call THEN
        -- The existing operator-owned job command is passed unchanged.
        -- Keep execution outside the error handler so it is never retried here.
        EXECUTE p_legacy_command;
    END IF;
    RETURN should_call;
END;
$$;
REVOKE ALL ON FUNCTION pp416_registration_gate.dispatch(text, text) FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
