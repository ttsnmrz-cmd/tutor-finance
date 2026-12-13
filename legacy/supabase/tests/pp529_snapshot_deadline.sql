\set ON_ERROR_STOP on
-- Run only against an empty, disposable database using a role that can create roles.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE TABLE public.lessons (
    id bigint PRIMARY KEY, teacher_id bigint, timezone text, status text,
    time text, date date, duration integer
);
CREATE TABLE public.live_sessions (
    id bigint PRIMARY KEY, calendar_lesson_id bigint, teacher_id bigint, status text,
    material_snapshot_id bigint, started_at timestamptz, ended_at timestamptz,
    updated_at timestamptz
);
CREATE TABLE public.fixture_grants(id bigint PRIMARY KEY);
CREATE TABLE public.fixture_progress(id bigint PRIMARY KEY, revision integer);
CREATE FUNCTION public.fixture_revoke() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
    DELETE FROM public.fixture_grants WHERE id=NEW.id;
    RETURN NEW;
END $$;
CREATE TRIGGER fixture_revoke AFTER UPDATE OF status ON public.live_sessions
    FOR EACH ROW WHEN(NEW.status='completed') EXECUTE FUNCTION public.fixture_revoke();

\ir ../drafts/20261210_pp416_snapshot_finish_guard.sql
ALTER FUNCTION public.finish_due_snapshot_sessions(timestamptz) RENAME TO fixture_baseline;
\ir ../drafts/20261210_pp416_snapshot_finish_guard.sql
REVOKE ALL ON FUNCTION public.finish_due_snapshot_sessions(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finish_due_snapshot_sessions(timestamptz) TO service_role;
\ir ../drafts/20261212_pp529_snapshot_deadline_guard.sql

CREATE FUNCTION public.fixture_seed(n integer, teachers integer, ready integer)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    TRUNCATE lessons,live_sessions,fixture_grants,fixture_progress;
    INSERT INTO lessons
    SELECT i,1+(i-1)%teachers, CASE i%4 WHEN 0 THEN 'America/New_York'
        WHEN 1 THEN 'Europe/Minsk' WHEN 2 THEN 'Asia/Kathmandu' ELSE 'Pacific/Chatham' END,
        'pending','10:00',CURRENT_DATE+CASE WHEN i<=ready THEN -2 ELSE 2 END,60
    FROM generate_series(1,n) i;
    INSERT INTO live_sessions SELECT id,id,teacher_id,'active',id,now(),NULL,NULL FROM lessons;
    INSERT INTO fixture_grants SELECT id FROM lessons;
    INSERT INTO fixture_progress SELECT id,1 FROM lessons;
    ANALYZE lessons;
    ANALYZE live_sessions;
END $$;

\if :{?long_ready_bench}
\ir pp529_snapshot_ready_benchmark.sql
\quit
\endif

DO $test$
DECLARE base_result jsonb; candidate_result jsonb; state_sql text;
        baseline_sql text; candidate_sql text; reference timestamptz;
BEGIN
    PERFORM fixture_seed(1,1,0);
    IF pp_snapshot_deadline.has_possible_work(now()-interval '1 day',now()) THEN
        RAISE EXCEPTION 'Future session did not pass the early exclusion';
    END IF;
    UPDATE lessons SET date=CURRENT_DATE-2; -- Reschedule without touching the session.
    IF NOT pp_snapshot_deadline.has_possible_work(now()-interval '1 day',now()) THEN
        RAISE EXCEPTION 'Rescheduled session is no longer visible';
    END IF;
    PERFORM finish_due_snapshot_sessions(now()-interval '1 day');
    IF EXISTS (SELECT FROM fixture_grants) OR NOT EXISTS (
        SELECT FROM live_sessions JOIN fixture_progress USING(id)
        WHERE status='completed' AND ended_at IS NOT NULL AND material_snapshot_id=1 AND revision=1
    ) THEN RAISE EXCEPTION 'Automatic finish lost state or access effect'; END IF;

    UPDATE live_sessions SET status='active', ended_at=NULL;
    INSERT INTO fixture_grants VALUES(1);
    UPDATE lessons SET timezone='fixture/no-such-zone';
    IF NOT pp_snapshot_deadline.has_possible_work(now()-interval '1 day',now()) THEN
        RAISE EXCEPTION 'Unknown zone did not fall back';
    END IF;
    PERFORM finish_due_snapshot_sessions(now()-interval '1 day');
    IF NOT EXISTS (SELECT FROM live_sessions WHERE status='active') OR NOT EXISTS (SELECT FROM fixture_grants) THEN
        RAISE EXCEPTION 'Unknown timezone changed completion or access';
    END IF;

    -- Compare the original and new UPDATE with identical clocks and fixtures across
    -- every catalogue name, common DST transition dates and malformed/nullable inputs.
    SELECT prosrc INTO baseline_sql FROM pg_proc WHERE oid='public.fixture_baseline(timestamptz)'::regprocedure;
    SELECT prosrc INTO candidate_sql FROM pg_proc WHERE oid='public.finish_due_snapshot_sessions(timestamptz)'::regprocedure;
    baseline_sql := replace(replace(baseline_sql,'p_started_since','''2026-01-01Z''::timestamptz'),'now()','$1');
    candidate_sql := replace(replace(candidate_sql,'p_started_since','''2026-01-01Z''::timestamptz'),'now()','$1');
    state_sql := 'SELECT jsonb_build_array((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) FROM public.live_sessions s),'
                || '(SELECT jsonb_agg(id ORDER BY id) FROM public.fixture_grants),'
                || '(SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM public.fixture_progress p))';
    FOREACH reference IN ARRAY ARRAY[
        '2026-03-08 07:15Z'::timestamptz, '2026-03-29 01:45Z'::timestamptz,
        '2026-10-25 01:45Z'::timestamptz, '2026-11-01 06:45Z'::timestamptz,
        '2026-01-12 11:15Z'::timestamptz, '2026-01-12 11:14:59.999999Z'::timestamptz
    ] LOOP
        TRUNCATE lessons,live_sessions,fixture_grants,fixture_progress;
        INSERT INTO lessons
        SELECT row_number() OVER (ORDER BY z.name, t.label),1,z.name,'pending',t.label,
               (reference AT TIME ZONE 'UTC')::date,0
        FROM pg_timezone_names z CROSS JOIN
            (VALUES ('00:00'),('01:30'),('02:30'),('11:00'),('23:59')) t(label);
        INSERT INTO lessons VALUES
            (100001,1,'bad/zone','pending','10:00',CURRENT_DATE,0),
            (100002,1,NULL,'pending','10:00',CURRENT_DATE,0),
            (100003,1,'UTC','pending','24:00',CURRENT_DATE,0),
            (100004,1,'UTC','pending','10:00',NULL,0),
            (100005,1,'UTC','pending','10:00',CURRENT_DATE,NULL),
            (100006,1,'UTC','cancelled_free','10:00',CURRENT_DATE-2,0);
        INSERT INTO live_sessions
        SELECT id,id,teacher_id,'active',id,'2026-01-01Z',NULL,NULL FROM lessons;
        INSERT INTO fixture_grants SELECT id FROM lessons;
        INSERT INTO fixture_progress SELECT id,1 FROM lessons;
        FOR i IN 1..2 LOOP
            IF i=2 THEN DELETE FROM lessons WHERE id=100001; END IF;
            BEGIN
                EXECUTE baseline_sql USING reference;
                EXECUTE state_sql INTO base_result;
                RAISE SQLSTATE 'P0529';
            EXCEPTION WHEN SQLSTATE 'P0529' THEN NULL;
            END;
            BEGIN
                EXECUTE candidate_sql USING reference;
                EXECUTE state_sql INTO candidate_result;
                RAISE SQLSTATE 'P0529';
            EXCEPTION WHEN SQLSTATE 'P0529' THEN NULL;
            END;
            IF base_result IS DISTINCT FROM candidate_result THEN
                RAISE EXCEPTION 'Timezone/result divergence at %',reference;
            END IF;
        END LOOP;
    END LOOP;
    IF has_schema_privilege('authenticated','pp_snapshot_deadline','USAGE')
       OR has_function_privilege('anon','public.finish_due_snapshot_sessions(timestamptz)','EXECUTE') THEN
        RAISE EXCEPTION 'Unexpected client access';
    END IF;
END $test$;
SELECT 'PASS timezone catalogue, DST, deadline boundaries, reschedule, snapshot, progress and ACL' result;

CREATE TEMP TABLE fixture_metrics (
    teachers int, sessions int, due int, variant text, elapsed_ms double precision
);
DO $bench$
DECLARE n integer; teacher_count integer; ready integer; sample int; candidate boolean;
        begin_at timestamptz; elapsed double precision;
BEGIN
    FOREACH n IN ARRAY ARRAY[1,100,1000,10000] LOOP
        teacher_count := greatest(1,n/10);
        FOREACH ready IN ARRAY ARRAY[0,1] LOOP
            PERFORM fixture_seed(n,teacher_count,ready);
            FOR sample IN 1..16 LOOP
                FOREACH candidate IN ARRAY ARRAY[sample%2=0,sample%2<>0] LOOP
                    BEGIN
                        begin_at:=clock_timestamp();
                        IF candidate THEN
                            PERFORM finish_due_snapshot_sessions(now()-interval '1 day');
                        ELSE
                            PERFORM fixture_baseline(now()-interval '1 day');
                        END IF;
                        elapsed:=1000*extract(epoch FROM clock_timestamp()-begin_at);
                        RAISE SQLSTATE 'P0529';
                    EXCEPTION WHEN SQLSTATE 'P0529' THEN NULL;
                    END;
                    IF sample>1 THEN
                        INSERT INTO fixture_metrics VALUES(teacher_count,n,ready,
                            CASE WHEN candidate THEN 'candidate' ELSE 'baseline' END,elapsed);
                    END IF;
                END LOOP;
            END LOOP;
        END LOOP;
    END LOOP;
END $bench$;
SELECT teachers,sessions,due,variant,
       round((percentile_cont(.50) WITHIN GROUP (ORDER BY elapsed_ms))::numeric,3) p50_ms,
       round((percentile_cont(.95) WITHIN GROUP (ORDER BY elapsed_ms))::numeric,3) p95_ms
FROM fixture_metrics GROUP BY 1,2,3,4 ORDER BY 2,3,4;

SELECT fixture_seed(1,1,0);
\set QUIET 1
-- Inspect the real UPDATE, rather than the wrapper function's Result node.
DO $plan$
DECLARE statement text; plan jsonb;
BEGIN
    SELECT replace(prosrc,'p_started_since','(now()-interval ''1 day'')')
    INTO statement FROM pg_proc WHERE oid='public.finish_due_snapshot_sessions(timestamptz)'::regprocedure;
    EXECUTE 'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' || statement INTO plan;
    IF NOT jsonb_path_exists(plan, '$.** ? (@."Function Name" == "pg_timezone_names" && @."Actual Loops" == 0)') THEN
        RAISE EXCEPTION 'Future session did not skip the catalogue: %',plan;
    END IF;
END $plan$;
SELECT 'PASS catalogue node skipped in actual future UPDATE' result;

CREATE TEMP TABLE fixture_acl AS
    SELECT proacl FROM pg_proc WHERE oid='public.finish_due_snapshot_sessions(timestamptz)'::regprocedure;
\ir ../drafts/20261212_pp529_snapshot_deadline_rollback.sql
DO $rollback$
BEGIN
    IF to_regnamespace('pp_snapshot_deadline') IS NOT NULL OR NOT EXISTS (
        SELECT FROM pg_proc p, fixture_acl a
        WHERE p.oid='public.finish_due_snapshot_sessions(timestamptz)'::regprocedure
          AND p.proacl IS NOT DISTINCT FROM a.proacl
          AND p.prosrc=(SELECT prosrc FROM pg_proc WHERE oid='public.fixture_baseline(timestamptz)'::regprocedure)
    ) THEN RAISE EXCEPTION 'Rollback did not restore the #451 function and ACL'; END IF;
END $rollback$;
SELECT 'PASS rollback restored exact #451 body and preserved ACL' result;
