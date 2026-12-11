\set ON_ERROR_STOP on
-- Disposable PostgreSQL fixture; network and vault are deliberately mocked.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA vault;
CREATE TABLE vault.decrypted_secrets(name text,decrypted_secret text);
CREATE SCHEMA net;
CREATE TABLE net.requests(id bigint GENERATED ALWAYS AS IDENTITY, url text, body jsonb);
CREATE FUNCTION net.http_post(url text,body jsonb,params jsonb DEFAULT '{}'::jsonb,headers jsonb DEFAULT '{}'::jsonb,timeout_milliseconds integer DEFAULT 1000)
RETURNS bigint LANGUAGE sql AS $$ INSERT INTO net.requests(url,body) VALUES($1,$2) RETURNING id $$;
CREATE TABLE public.students(id uuid PRIMARY KEY,teacher_id uuid NOT NULL,archived boolean DEFAULT false,telegram_chat_id bigint);
CREATE TABLE public.profiles(id uuid PRIMARY KEY,telegram_chat_id bigint);
CREATE TABLE public.homework_assignments(id uuid PRIMARY KEY,teacher_id uuid NOT NULL,student_id uuid NOT NULL,status text NOT NULL DEFAULT 'assigned',assigned_at timestamptz NOT NULL DEFAULT now(),submitted_at timestamptz,reviewed_at timestamptz,unassigned_at timestamptz);
CREATE TABLE public.platform_teacher_controls(teacher_id uuid PRIMARY KEY,active boolean NOT NULL);
CREATE FUNCTION public.platform_live_enabled(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT coalesce((SELECT active FROM public.platform_teacher_controls WHERE teacher_id=$1),true) $$;
INSERT INTO public.students VALUES('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000010',false,101),('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000010',false,NULL);
INSERT INTO public.profiles VALUES('00000000-0000-4000-8000-000000000010',202);
INSERT INTO public.homework_assignments(id,teacher_id,student_id) VALUES('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000001');
\ir ../../legacy/supabase/drafts/20261211_homework_telegram_notifications.sql
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.telegram_homework_events) THEN RAISE EXCEPTION 'Historical work backfilled'; END IF;
 IF (SELECT telegram_notify_homework FROM public.students WHERE id='00000000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'Preference enabled by default'; END IF;
END $$;
INSERT INTO vault.decrypted_secrets VALUES('pp_homework_notify_url','https://synthetic.supabase.co/functions/v1/notify-homework'),('pp_homework_notify_secret',repeat('x',32));
UPDATE public.students SET telegram_notify_homework=true;
INSERT INTO public.homework_assignments(id,teacher_id,student_id) VALUES('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000002');
UPDATE public.homework_assignments SET status='in_progress' WHERE id='00000000-0000-4000-8000-000000000021';
UPDATE public.homework_assignments SET status='submitted',submitted_at='2026-12-11 12:00:00+00' WHERE id='00000000-0000-4000-8000-000000000021';
UPDATE public.homework_assignments SET status='submitted' WHERE id='00000000-0000-4000-8000-000000000021';
UPDATE public.homework_assignments SET status='returned',reviewed_at='2026-12-11 12:01:00+00' WHERE id='00000000-0000-4000-8000-000000000021';
UPDATE public.homework_assignments SET status='in_progress' WHERE id='00000000-0000-4000-8000-000000000021';
UPDATE public.homework_assignments SET status='submitted',submitted_at='2026-12-11 12:02:00+00' WHERE id='00000000-0000-4000-8000-000000000021';
UPDATE public.homework_assignments SET status='reviewed',reviewed_at='2026-12-11 12:03:00+00' WHERE id='00000000-0000-4000-8000-000000000021';
DO $$ BEGIN
 IF (SELECT count(*) FROM public.telegram_homework_events)<>5 OR (SELECT count(*) FROM net.requests)<>5 THEN RAISE EXCEPTION 'Expected 5 actual transitions and 5 dispatches'; END IF;
 IF (SELECT count(*) FROM public.telegram_homework_events WHERE event_type='submitted')<>2 THEN RAISE EXCEPTION 'Resubmission lost or duplicated'; END IF;
 IF EXISTS(SELECT 1 FROM public.telegram_homework_events WHERE assignment_id='00000000-0000-4000-8000-000000000022') THEN RAISE EXCEPTION 'Disconnected student notified'; END IF;
 IF EXISTS(SELECT 1 FROM net.requests WHERE body - 'event_id' <> '{}'::jsonb) THEN RAISE EXCEPTION 'Private data in HTTP payload'; END IF;
 IF has_table_privilege('anon','public.telegram_homework_events','SELECT') OR has_table_privilege('authenticated','public.telegram_homework_events','SELECT') OR has_table_privilege('authenticated','public.telegram_homework_events','UPDATE') THEN RAISE EXCEPTION 'Queue exposed to client'; END IF;
 IF has_schema_privilege('authenticated','pp_homework_notify','USAGE') THEN RAISE EXCEPTION 'Internal schema exposed'; END IF;
END $$;
UPDATE public.students SET telegram_notify_homework=false;
INSERT INTO public.homework_assignments(id,teacher_id,student_id) VALUES('00000000-0000-4000-8000-000000000023','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000001');
UPDATE public.homework_assignments SET status='submitted',submitted_at=now() WHERE id='00000000-0000-4000-8000-000000000023';
UPDATE public.homework_assignments SET status='reviewed',reviewed_at=now() WHERE id='00000000-0000-4000-8000-000000000023';
DO $$ BEGIN
 IF (SELECT count(*) FROM public.telegram_homework_events WHERE assignment_id='00000000-0000-4000-8000-000000000023')<>1 OR NOT EXISTS(SELECT 1 FROM public.telegram_homework_events WHERE assignment_id='00000000-0000-4000-8000-000000000023' AND event_type='submitted') THEN RAISE EXCEPTION 'Student opt-out or teacher delivery wrong'; END IF;
END $$;
SELECT 'PASS homework notification transitions, preference and queue access';
