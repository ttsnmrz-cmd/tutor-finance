-- Review draft for #416 A1. This file does not create, change or start a cron job.
BEGIN;
CREATE SCHEMA pp416_reminder_gate;
REVOKE ALL ON SCHEMA pp416_reminder_gate FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION pp416_reminder_gate.has_possible_due(
    p_now timestamptz, p_max_delay_seconds integer
) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
    SELECT CASE
        WHEN p_now IS NULL OR p_max_delay_seconds IS NULL
          OR p_max_delay_seconds NOT BETWEEN 0 AND 120 THEN true
        ELSE EXISTS (
            SELECT 1
            FROM public.lessons l
            WHERE l.status = 'pending'
              AND l.date BETWEEN (p_now AT TIME ZONE 'UTC')::date - 2
                             AND (p_now AT TIME ZONE 'UTC')::date + 3
              AND CASE
                  -- JS and PostgreSQL can choose different sides of a DST transition.
                  -- Only fixed UTC and modern Minsk are classified in this pilot.
                  WHEN coalesce(nullif(l.timezone, ''), 'Europe/Minsk')
                          NOT IN ('Europe/Minsk', 'UTC', 'Etc/UTC', 'GMT')
                    OR l.date NOT BETWEEN DATE '2020-01-01' AND DATE '2030-12-31'
                    OR replace(left(coalesce(nullif(l.time, ''), '11:00'), 5), '.', ':')
                          !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
                  THEN true
                  ELSE EXISTS (
                      SELECT 1 FROM (VALUES (
                          (l.date + replace(left(coalesce(nullif(l.time, ''), '11:00'), 5), '.', ':')::time)
                          AT TIME ZONE coalesce(nullif(l.timezone, ''), 'Europe/Minsk')
                      )) AS candidate(starts_at)
                      WHERE candidate.starts_at BETWEEN p_now + interval '9 minutes'
                          AND p_now + interval '10 minutes' + make_interval(secs => p_max_delay_seconds)
                         OR candidate.starts_at BETWEEN p_now + interval '59 minutes'
                          AND p_now + interval '60 minutes' + make_interval(secs => p_max_delay_seconds)
                  )
              END
        )
    END;
$$;
REVOKE ALL ON FUNCTION pp416_reminder_gate.has_possible_due(timestamptz, integer) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION pp416_reminder_gate.dispatch(p_mode text, p_legacy_command text, p_max_delay_seconds integer DEFAULT NULL)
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
            should_call := COALESCE(pp416_reminder_gate.has_possible_due(pg_catalog.clock_timestamp(), p_max_delay_seconds), true);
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
REVOKE ALL ON FUNCTION pp416_reminder_gate.dispatch(text, text, integer) FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
