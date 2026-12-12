\set ON_ERROR_STOP on
-- Run only against an empty, disposable database with dblink and local trust.
CREATE EXTENSION dblink;
CREATE SCHEMA auth;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS
    $$SELECT '00000000-0000-0000-0000-000000000001'::uuid$$;
CREATE TABLE public.lessons (
    id bigint PRIMARY KEY, teacher_id uuid, timezone text, status text,
    time text, date date, duration integer
);
CREATE TABLE public.live_sessions (
    id uuid PRIMARY KEY, calendar_lesson_id bigint, teacher_id uuid, status text,
    material_snapshot_id uuid, started_at timestamptz, ended_at timestamptz,
    updated_at timestamptz
);
CREATE TABLE public.students(id uuid, teacher_id uuid, archived boolean);
CREATE TABLE public.live_session_participants(session_id uuid, student_id uuid);
CREATE TABLE public.live_snapshot_progress(session_id uuid,snapshot_id uuid,student_id uuid,revision bigint);
CREATE TABLE public.live_snapshot_finish_ack(session_id uuid,snapshot_id uuid,student_id uuid,revision bigint);
CREATE TABLE public.fixture_grants(id uuid PRIMARY KEY);
CREATE FUNCTION public.fixture_revoke() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
    DELETE FROM public.fixture_grants WHERE id=NEW.id;
    RETURN NEW;
END $$;
CREATE TRIGGER fixture_revoke AFTER UPDATE OF status ON public.live_sessions
    FOR EACH ROW WHEN(NEW.status='completed') EXECUTE FUNCTION public.fixture_revoke();
\ir ../migrations/20261204_finish_with_saved_progress.sql
\ir ../drafts/20261212_finish_calendar_status.sql
\ir ../drafts/20261212_pp529_snapshot_deadline_guard.sql

CREATE FUNCTION public.fixture_seed() RETURNS void LANGUAGE plpgsql AS $$
DECLARE teacher uuid:='00000000-0000-0000-0000-000000000001';
        snapshot uuid:='00000000-0000-0000-0000-000000000002';
        session_id uuid:='00000000-0000-0000-0000-000000000003';
        student uuid:='00000000-0000-0000-0000-000000000004';
BEGIN
    TRUNCATE lessons,live_sessions,students,live_session_participants,live_snapshot_progress,
        live_snapshot_finish_ack,fixture_grants;
    INSERT INTO lessons VALUES(1,teacher,'America/New_York','pending','10:00',CURRENT_DATE-2,60);
    INSERT INTO live_sessions VALUES(session_id,1,teacher,'active',snapshot,now(),NULL,NULL);
    INSERT INTO fixture_grants VALUES(session_id);
    INSERT INTO students VALUES(student,teacher,false);
    INSERT INTO live_session_participants VALUES(session_id,student);
END $$;

CREATE FUNCTION public.fixture_assert_lock() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    FOR i IN 1..100 LOOP
        PERFORM pg_stat_clear_snapshot();
        IF EXISTS(SELECT FROM pg_stat_activity WHERE application_name='pp529_waiter' AND wait_event_type='Lock') THEN
            RETURN;
        END IF;
        PERFORM pg_sleep(.02);
    END LOOP;
    RAISE EXCEPTION 'Waiting connection did not reach a lock';
END $$;

SELECT dblink_connect('holder','dbname='||current_database()||' application_name=pp529_holder');
SELECT dblink_connect('waiter','dbname='||current_database()||' application_name=pp529_waiter');
SELECT dblink_exec('waiter','SET statement_timeout = ''8s''');
CREATE TEMP TABLE fixture_commands(kind text PRIMARY KEY, sql text);
INSERT INTO fixture_commands VALUES
 ('cron', 'DO $$ BEGIN PERFORM public.finish_due_snapshot_sessions(now()-interval ''1 day''); END $$'),
 ('manual', 'DO $$ BEGIN PERFORM public.finish_calendar_live_session_with_saved_progress(
 ''00000000-0000-0000-0000-000000000003'',''00000000-0000-0000-0000-000000000002'',
 ''{"00000000-0000-0000-0000-000000000004":0}''::jsonb,
 ARRAY[''00000000-0000-0000-0000-000000000004''::uuid]); END $$'),
 ('save', 'DO $$ BEGIN
 PERFORM id FROM public.live_sessions WHERE id=''00000000-0000-0000-0000-000000000003''
 AND status=''active'' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION ''Session closed before save''; END IF;
 INSERT INTO public.live_snapshot_progress VALUES(
 ''00000000-0000-0000-0000-000000000003'',''00000000-0000-0000-0000-000000000002'',
 ''00000000-0000-0000-0000-000000000004'',1); END $$');

-- Each seed commits before the independent connections start.
SELECT fixture_seed();
SELECT dblink_exec('holder','BEGIN');
SELECT dblink_exec('holder',(SELECT sql FROM fixture_commands WHERE kind='manual'));
SELECT dblink_send_query('waiter',(SELECT sql FROM fixture_commands WHERE kind='cron'));
SELECT fixture_assert_lock();
SELECT dblink_exec('holder','COMMIT');
SELECT * FROM dblink_get_result('waiter') AS x(status text);
SELECT * FROM dblink_get_result('waiter') AS x(status text);

CREATE FUNCTION public.fixture_assert_completion(expected_revisions integer) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT FROM fixture_grants) OR NOT EXISTS (
        SELECT FROM live_sessions s JOIN lessons l ON l.id=s.calendar_lesson_id
        WHERE s.status='completed' AND s.ended_at IS NOT NULL
          AND s.material_snapshot_id='00000000-0000-0000-0000-000000000002'
          AND l.status='conducted'
    ) OR (SELECT count(*) FROM live_snapshot_progress WHERE revision=1)<>expected_revisions THEN
        RAISE EXCEPTION 'Completion, access, linked lesson or saved progress mismatch';
    END IF;
END $$;
SELECT fixture_assert_completion(0);

SELECT fixture_seed();
SELECT dblink_exec('holder','BEGIN');
SELECT dblink_exec('holder',(SELECT sql FROM fixture_commands WHERE kind='cron'));
SELECT dblink_send_query('waiter',(SELECT sql FROM fixture_commands WHERE kind='manual'));
SELECT fixture_assert_lock();
SELECT dblink_exec('holder','COMMIT');
SELECT * FROM dblink_get_result('waiter') AS x(status text);
SELECT * FROM dblink_get_result('waiter') AS x(status text);
SELECT fixture_assert_completion(0);

SELECT fixture_seed();
SELECT dblink_exec('holder','BEGIN');
SELECT dblink_exec('holder',(SELECT sql FROM fixture_commands WHERE kind='save'));
SELECT dblink_send_query('waiter',(SELECT sql FROM fixture_commands WHERE kind='cron'));
SELECT fixture_assert_lock();
SELECT dblink_exec('holder','COMMIT');
SELECT * FROM dblink_get_result('waiter') AS x(status text);
SELECT * FROM dblink_get_result('waiter') AS x(status text);
SELECT fixture_assert_completion(1);
SELECT dblink_disconnect('holder'),dblink_disconnect('waiter');
SELECT 'PASS manual/cron in both orders, concurrent progress lock, snapshot, calendar and access state' result;
