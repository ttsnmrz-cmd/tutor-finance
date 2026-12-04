-- Isolated authorization fixture, not a production schema.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA auth TO authenticated,anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE TABLE public.lessons(id bigint PRIMARY KEY,teacher_id uuid,status text);
CREATE TABLE public.live_sessions(id uuid PRIMARY KEY,calendar_lesson_id bigint,teacher_id uuid,status text,ended_at timestamptz,material_snapshot_id uuid,material_version_id uuid,updated_at timestamptz);
CREATE TABLE public.live_material_snapshots(id uuid PRIMARY KEY,session_id uuid,teacher_id uuid,body jsonb);
CREATE TABLE public.teaching_lesson_versions(id uuid PRIMARY KEY,teacher_id uuid,body jsonb);
CREATE TABLE public.calendar_live_notes(lesson_id bigint PRIMARY KEY,teacher_id uuid,plain text);
CREATE TABLE public.fixture_access(teacher_id uuid PRIMARY KEY,mode text);
CREATE FUNCTION public.platform_teacher_access_mode() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$SELECT coalesce((SELECT mode FROM public.fixture_access WHERE teacher_id=auth.uid()),'active')$$;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.lessons TO authenticated;
CREATE POLICY own_lessons ON public.lessons FOR SELECT TO authenticated USING(teacher_id=auth.uid());
INSERT INTO auth.users VALUES ('10000000-0000-0000-0000-000000000001'),('20000000-0000-0000-0000-000000000002');
INSERT INTO public.lessons VALUES
 (1,'10000000-0000-0000-0000-000000000001','conducted'),
 (2,'10000000-0000-0000-0000-000000000001','pending'),
 (3,'20000000-0000-0000-0000-000000000002','conducted'),
 (4,'10000000-0000-0000-0000-000000000001','conducted'),
 (5,'10000000-0000-0000-0000-000000000001','conducted'),
 (6,'10000000-0000-0000-0000-000000000001','conducted');
INSERT INTO public.live_sessions VALUES
 ('40000000-0000-0000-0000-000000000004',4,'10000000-0000-0000-0000-000000000001','active',NULL,NULL,NULL,now()),
 ('50000000-0000-0000-0000-000000000005',5,'10000000-0000-0000-0000-000000000001','completed',now(),'51000000-0000-0000-0000-000000000005',NULL,now()),
 ('60000000-0000-0000-0000-000000000006',6,'10000000-0000-0000-0000-000000000001','completed',NULL,NULL,NULL,now());
INSERT INTO public.live_material_snapshots VALUES ('51000000-0000-0000-0000-000000000005','50000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000001','{"title":"Historical title"}');
INSERT INTO public.calendar_live_notes VALUES (5,'10000000-0000-0000-0000-000000000001','Original notes');
