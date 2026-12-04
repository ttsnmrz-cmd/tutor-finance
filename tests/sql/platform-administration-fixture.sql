-- Minimal isolated PostgreSQL model of the Supabase tables used by the migration.
-- Not a production schema or a substitute for real Supabase integration tests.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE ROLE authenticator NOINHERIT LOGIN;
GRANT anon,authenticated,service_role TO authenticator;
CREATE SCHEMA auth;
CREATE SCHEMA storage;
CREATE SCHEMA realtime;
GRANT USAGE ON SCHEMA auth,storage,realtime TO anon,authenticated,service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.role',true),'')$$;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,created_at timestamptz DEFAULT now(),email_confirmed_at timestamptz,last_sign_in_at timestamptz,raw_user_meta_data jsonb DEFAULT '{}',invited_at timestamptz,confirmation_sent_at timestamptz,encrypted_password text);
CREATE TABLE public.profiles(id uuid PRIMARY KEY,name text);
CREATE TABLE public.students(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),teacher_id uuid,archived boolean DEFAULT false);
CREATE TABLE public.lessons(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),teacher_id uuid,status text);
CREATE TABLE public.teaching_lesson_plans(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),teacher_id uuid,body jsonb DEFAULT '{}');
CREATE TABLE public.homework_assignments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),teacher_id uuid);
CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text,name text,metadata jsonb);
CREATE TABLE realtime.messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),teacher_id uuid,extension text DEFAULT 'broadcast');
CREATE TABLE public.live_sessions(id uuid PRIMARY KEY,teacher_id uuid,status text NOT NULL);
CREATE TABLE public.live_session_participants(session_id uuid,student_id uuid);
CREATE TABLE public.student_portal_access(student_id uuid,teacher_id uuid,access_token uuid);
CREATE FUNCTION public.check_live_realtime_rate(uuid,uuid,text) RETURNS void LANGUAGE sql AS $$ SELECT NULL::void $$;
CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.topic',true)$$;
CREATE TABLE realtime.fixture_delivery(payload jsonb,event text,topic text,private boolean);
CREATE FUNCTION realtime.send(jsonb,text,text,boolean) RETURNS void LANGUAGE sql AS $$
 INSERT INTO realtime.fixture_delivery VALUES($1,$2,$3,$4)
$$;
CREATE FUNCTION storage.allow_any_operation(text[]) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT coalesce(current_setting('fixture.storage_operation',true)=ANY($1),false)
$$;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['profiles','students','lessons','teaching_lesson_plans','homework_assignments'] LOOP
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.%I TO authenticated',t);
 EXECUTE format('CREATE POLICY tenant ON public.%I FOR ALL TO authenticated USING (%I=auth.uid()) WITH CHECK (%I=auth.uid())',t,CASE WHEN t='profiles' THEN 'id' ELSE 'teacher_id' END,CASE WHEN t='profiles' THEN 'id' ELSE 'teacher_id' END);
 END LOOP;
END $$;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated;
CREATE POLICY tenant ON storage.objects FOR ALL TO authenticated USING(split_part(name,'/',1)=auth.uid()::text) WITH CHECK(split_part(name,'/',1)=auth.uid()::text);
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT ON realtime.messages TO authenticated;
CREATE POLICY tenant ON realtime.messages FOR ALL TO authenticated USING(teacher_id=auth.uid()) WITH CHECK(teacher_id=auth.uid());
