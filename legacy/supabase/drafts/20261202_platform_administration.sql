-- DRAFT: Platform Administration MVP. Apply only after the documented
-- preflight and isolated Supabase regression tests, then deploy the Edge
-- Function and frontend together. No production data is deleted.
BEGIN;

CREATE TABLE IF NOT EXISTS public.platform_teacher_controls (
 teacher_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 access_status text NOT NULL DEFAULT 'active' CHECK(access_status IN ('active','paused','blocked')),
 pause_until timestamptz,
 access_reason text NOT NULL DEFAULT '' CHECK(char_length(access_reason)<=500),
 plan text NOT NULL DEFAULT 'free',
 student_limit integer NOT NULL DEFAULT 10 CHECK(student_limit BETWEEN 0 AND 100000),
 material_limit integer CHECK(material_limit BETWEEN 0 AND 100000),
 storage_alert_bytes bigint CHECK(storage_alert_bytes BETWEEN 1 AND 1048576000000),
 admin_note text NOT NULL DEFAULT '' CHECK(char_length(admin_note)<=4000),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(access_status='paused' OR pause_until IS NULL)
);
ALTER TABLE public.platform_teacher_controls ADD COLUMN IF NOT EXISTS trial_ends_on date;
ALTER TABLE public.platform_teacher_controls DROP CONSTRAINT IF EXISTS platform_teacher_controls_plan_check;
ALTER TABLE public.platform_teacher_controls ADD CONSTRAINT platform_teacher_controls_plan_check
 CHECK(plan IN ('free','beta','custom','demo','paid'));

-- Null keeps the account on the plan default. No quota enforcement.
CREATE OR REPLACE FUNCTION public.platform_storage_alert(p_plan text,p_trial date,p_override bigint)
RETURNS bigint LANGUAGE sql IMMUTABLE SET search_path=''
AS $$
 SELECT coalesce(p_override,case when p_plan='paid' then 10737418240::bigint
   when p_plan='demo' or p_trial is not null then 524288000::bigint end)
$$;
REVOKE ALL ON FUNCTION public.platform_storage_alert(text,date,bigint) FROM PUBLIC,anon,authenticated;

CREATE TABLE IF NOT EXISTS public.platform_admin_audit (
 id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
 actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 teacher_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 action text NOT NULL,
 reason text NOT NULL DEFAULT '',
 before_state jsonb,
 after_state jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS platform_admin_audit_teacher_time_idx ON public.platform_admin_audit(teacher_id,created_at DESC);
ALTER TABLE public.platform_teacher_controls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_admin_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_teacher_controls,public.platform_admin_audit FROM PUBLIC,anon,authenticated;
REVOKE ALL ON public.platform_admin_audit FROM service_role;

CREATE TABLE IF NOT EXISTS public.platform_teacher_invites (
 email text PRIMARY KEY CHECK(email=lower(btrim(email))),
 attempt_id uuid NOT NULL UNIQUE,
 actor_id uuid NOT NULL,
 teacher_id uuid,
 state text NOT NULL CHECK(state IN ('pending','sent')),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.platform_teacher_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_teacher_invites FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.platform_reserve_teacher_invite(p_actor_id uuid,p_email text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE normalized text:=lower(btrim(p_email)); attempt uuid:=pg_catalog.gen_random_uuid(); reserved uuid;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.platform_admins WHERE user_id=p_actor_id) THEN
  RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501';
 END IF;
 IF normalized IS NULL OR length(normalized)>254 OR normalized !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' THEN
  RAISE EXCEPTION 'Invalid email' USING ERRCODE='22023';
 END IF;
 INSERT INTO public.platform_teacher_invites(email,attempt_id,actor_id,state)
 VALUES(normalized,attempt,p_actor_id,'pending')
 ON CONFLICT(email) DO NOTHING
 RETURNING attempt_id INTO reserved;
 IF reserved IS NULL THEN
  RETURN jsonb_build_object('status','reserved_or_sent');
 END IF;
 IF EXISTS(SELECT 1 FROM auth.users WHERE lower(btrim(email))=normalized) THEN
  DELETE FROM public.platform_teacher_invites WHERE attempt_id=attempt;
  RETURN jsonb_build_object('status','account_exists');
 END IF;
 INSERT INTO public.platform_admin_audit(actor_id,action,after_state)
 VALUES(p_actor_id,'invite_requested',jsonb_build_object('attempt_id',attempt));
 RETURN jsonb_build_object('status','reserved','attempt_id',attempt);
END $$;

CREATE OR REPLACE FUNCTION public.platform_reserve_teacher_reissue(p_actor_id uuid,p_email text,p_teacher_id uuid,p_minimum_age_seconds integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE invite public.platform_teacher_invites%ROWTYPE; recipient auth.users%ROWTYPE; attempt uuid:=pg_catalog.gen_random_uuid();
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.platform_admins WHERE user_id=p_actor_id) THEN
  RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501';
 END IF;
 -- One day minimum, and only with a deployment-verified ceiling on Auth OTP expiry.
 IF p_minimum_age_seconds IS NULL OR p_minimum_age_seconds NOT BETWEEN 86400 AND 604800 THEN
  RAISE EXCEPTION 'Unverified invitation expiry' USING ERRCODE='22023';
 END IF;
 SELECT * INTO invite FROM public.platform_teacher_invites WHERE email=lower(btrim(p_email)) FOR UPDATE;
 IF NOT FOUND OR invite.state<>'sent' OR invite.teacher_id IS DISTINCT FROM p_teacher_id THEN
  RETURN jsonb_build_object('status','reissue_unavailable');
 END IF;
 SELECT * INTO recipient FROM auth.users WHERE id=p_teacher_id FOR SHARE;
 IF NOT FOUND OR lower(btrim(recipient.email)) IS DISTINCT FROM invite.email OR recipient.invited_at IS NULL
  OR recipient.email_confirmed_at IS NOT NULL OR recipient.last_sign_in_at IS NOT NULL
  OR nullif(recipient.encrypted_password,'') IS NOT NULL OR recipient.confirmation_sent_at IS NULL
  OR recipient.raw_user_meta_data->>'platform_invited' IS DISTINCT FROM 'true'
  OR GREATEST(recipient.confirmation_sent_at,invite.updated_at)+make_interval(secs=>p_minimum_age_seconds)>now()
 THEN RETURN jsonb_build_object('status','reissue_unavailable'); END IF;
 INSERT INTO public.platform_admin_audit(actor_id,teacher_id,action,after_state)
 VALUES(p_actor_id,p_teacher_id,'invite_reissue_requested',jsonb_build_object('attempt_id',attempt,'previous_attempt_id',invite.attempt_id));
 UPDATE public.platform_teacher_invites SET actor_id=p_actor_id,attempt_id=attempt,state='pending',updated_at=now() WHERE email=invite.email;
 RETURN jsonb_build_object('status','reserved','attempt_id',attempt);
END $$;

CREATE OR REPLACE FUNCTION public.platform_finish_teacher_invite(p_attempt_id uuid,p_teacher_id uuid,p_delivery_failed boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE invite public.platform_teacher_invites%ROWTYPE;
BEGIN
 SELECT * INTO invite FROM public.platform_teacher_invites WHERE attempt_id=p_attempt_id AND state='pending' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invitation reservation unavailable' USING ERRCODE='22023'; END IF;
 IF p_delivery_failed THEN
  INSERT INTO public.platform_admin_audit(actor_id,action,after_state)
  VALUES(invite.actor_id,'invite_delivery_unconfirmed',jsonb_build_object('attempt_id',p_attempt_id));
  RETURN 'pending';
 END IF;
 IF (invite.teacher_id IS NOT NULL AND invite.teacher_id IS DISTINCT FROM p_teacher_id)
  OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_teacher_id AND lower(btrim(email))=invite.email) THEN
  RAISE EXCEPTION 'Invitation account unavailable' USING ERRCODE='22023';
 END IF;
 INSERT INTO public.platform_admin_audit(actor_id,teacher_id,action,reason,after_state)
 VALUES(invite.actor_id,p_teacher_id,CASE WHEN invite.teacher_id IS NULL THEN 'invite' ELSE 'invite_reissued' END,'Email invitation sent',jsonb_build_object('attempt_id',p_attempt_id));
 UPDATE public.platform_teacher_invites SET state='sent',teacher_id=p_teacher_id,updated_at=now() WHERE attempt_id=p_attempt_id;
 RETURN 'sent';
END $$;
REVOKE ALL ON FUNCTION public.platform_reserve_teacher_invite(uuid,text),public.platform_reserve_teacher_reissue(uuid,text,uuid,integer),public.platform_finish_teacher_invite(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.platform_reserve_teacher_invite(uuid,text),public.platform_reserve_teacher_reissue(uuid,text,uuid,integer),public.platform_finish_teacher_invite(uuid,uuid,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.platform_admin_is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.platform_admins a WHERE a.user_id=auth.uid()) $$;
REVOKE ALL ON FUNCTION public.platform_admin_is_admin() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_admin_is_admin() TO authenticated;

-- Called by RLS and PostgREST, always evaluates the caller, never an arbitrary
-- teacher supplied by the browser. Platform administrators cannot be suspended.
CREATE OR REPLACE FUNCTION public.platform_teacher_access_mode()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT CASE WHEN public.platform_admin_is_admin() THEN 'active'
 ELSE COALESCE((SELECT CASE WHEN c.access_status='paused' AND c.pause_until<=now() THEN 'active' ELSE c.access_status END
  FROM public.platform_teacher_controls c WHERE c.teacher_id=auth.uid()),'active') END
$$;
REVOKE ALL ON FUNCTION public.platform_teacher_access_mode() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_teacher_access_mode() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_platform_access_state()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('access_status',public.platform_teacher_access_mode(),'is_admin',public.platform_admin_is_admin());
END $$;
REVOKE ALL ON FUNCTION public.get_platform_access_state() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_platform_access_state() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_platform_admin_dashboard_v2()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE result jsonb;
BEGIN
 IF NOT public.platform_admin_is_admin() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 WITH eligible AS (
  SELECT u.id,u.email,u.created_at,u.email_confirmed_at,u.last_sign_in_at,u.raw_user_meta_data
  FROM auth.users u WHERE NOT EXISTS(SELECT 1 FROM public.platform_admins a WHERE a.user_id=u.id)
 ), student_counts AS (
  SELECT teacher_id,count(*) FILTER(WHERE archived IS NOT TRUE) active,count(*) FILTER(WHERE archived IS TRUE) archived
  FROM public.students GROUP BY teacher_id
 ), lesson_counts AS (
  SELECT teacher_id,count(*) total,count(*) FILTER(WHERE status='conducted') conducted FROM public.lessons GROUP BY teacher_id
 ), material_counts AS (
  SELECT teacher_id,count(*) total,COALESCE(sum(octet_length(body::text)),0) json_bytes
  FROM public.teaching_lesson_plans GROUP BY teacher_id
 ), homework_counts AS (
  SELECT teacher_id,count(*) total FROM public.homework_assignments GROUP BY teacher_id
 ), stored AS (
  SELECT split_part(name,'/',1) owner_key,bucket_id,
   CASE WHEN (metadata->>'size') ~ '^[0-9]{1,18}$' THEN (metadata->>'size')::numeric END bytes
  FROM storage.objects WHERE bucket_id IN ('classroom-images','classroom-media','teacher-documents')
 ), storage_counts AS (
  SELECT owner_key,count(*) file_count,count(*) FILTER(WHERE bytes IS NULL) unknown_files,
   CASE WHEN count(*) FILTER(WHERE bytes IS NULL)>0 THEN NULL ELSE COALESCE(sum(bytes),0) END storage_bytes,
   CASE WHEN count(*) FILTER(WHERE bucket_id='classroom-images' AND bytes IS NULL)>0 THEN NULL ELSE COALESCE(sum(bytes) FILTER(WHERE bucket_id='classroom-images'),0) END image_bytes,
   CASE WHEN count(*) FILTER(WHERE bucket_id='classroom-media' AND bytes IS NULL)>0 THEN NULL ELSE COALESCE(sum(bytes) FILTER(WHERE bucket_id='classroom-media'),0) END media_bytes
  FROM stored GROUP BY owner_key
 ), teacher_rows AS (
  SELECT u.id,u.email,COALESCE(NULLIF(trim(p.name),''),NULLIF(trim(u.raw_user_meta_data->>'full_name'),''),NULLIF(trim(u.raw_user_meta_data->>'name'),'')) name,
   u.created_at registered_at,u.email_confirmed_at IS NOT NULL email_confirmed,
   GREATEST(a.last_seen_at,u.last_sign_in_at) last_seen_at,
   COALESCE(s.active,0) students_count,COALESCE(s.archived,0) archived_students_count,
   COALESCE(l.total,0) lessons_count,COALESCE(l.conducted,0) conducted_lessons_count,
   COALESCE(m.total,0) materials_count,COALESCE(m.json_bytes,0) material_body_bytes,
   COALESCE(h.total,0) homework_count,
   COALESCE(f.file_count,0) file_count,COALESCE(f.unknown_files,0) storage_unknown_files,
   CASE WHEN f.owner_key IS NULL THEN 0 ELSE f.storage_bytes END storage_bytes,
   CASE WHEN f.owner_key IS NULL THEN 0 ELSE f.image_bytes END image_bytes,
   CASE WHEN f.owner_key IS NULL THEN 0 ELSE f.media_bytes END media_bytes,
   CASE WHEN c.access_status='paused' AND c.pause_until<=now() THEN 'active' ELSE COALESCE(c.access_status,'active') END access_status,
   CASE WHEN c.pause_until>now() THEN c.pause_until ELSE NULL END pause_until,
   COALESCE(c.access_reason,'') access_reason,COALESCE(c.plan,'free') plan,c.trial_ends_on,
   COALESCE(c.student_limit,10) student_limit,c.material_limit,
   public.platform_storage_alert(c.plan,c.trial_ends_on,c.storage_alert_bytes) storage_alert_bytes,
   c.storage_alert_bytes IS NULL storage_alert_default,COALESCE(c.admin_note,'') admin_note
  FROM eligible u LEFT JOIN public.profiles p ON p.id=u.id
  LEFT JOIN public.platform_teacher_activity a ON a.user_id=u.id
  LEFT JOIN public.platform_teacher_controls c ON c.teacher_id=u.id
  LEFT JOIN student_counts s ON s.teacher_id=u.id LEFT JOIN lesson_counts l ON l.teacher_id=u.id
  LEFT JOIN material_counts m ON m.teacher_id=u.id LEFT JOIN homework_counts h ON h.teacher_id=u.id
  LEFT JOIN storage_counts f ON f.owner_key=u.id::text
 )
 SELECT jsonb_build_object(
  'version',2,
  'total_teachers',count(*),
  'new_last_7_days',count(*) FILTER(WHERE registered_at>=now()-interval '7 days'),
  'active_last_7_days',count(*) FILTER(WHERE last_seen_at>=now()-interval '7 days'),
  'total_students',COALESCE(sum(students_count),0),
  'total_materials',COALESCE(sum(materials_count),0),
  'total_storage_bytes',CASE WHEN count(*) FILTER(WHERE storage_unknown_files>0)>0 THEN NULL ELSE COALESCE(sum(storage_bytes),0) END,
  'teachers',COALESCE(jsonb_agg(to_jsonb(teacher_rows) ORDER BY registered_at DESC,id),'[]'::jsonb),
  'registrations',(SELECT jsonb_agg(jsonb_build_object('day',d.day,'count',(SELECT count(*) FROM eligible u WHERE (u.created_at AT TIME ZONE 'UTC')::date=d.day)) ORDER BY d.day)
    FROM (SELECT (now() AT TIME ZONE 'UTC')::date-i AS day FROM generate_series(0,6) AS i) d)
 ) INTO result FROM teacher_rows;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.get_platform_admin_dashboard_v2() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_platform_admin_dashboard_v2() TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_admin_update_teacher(
 p_teacher_id uuid,p_access_status text,p_pause_until timestamptz,p_reason text,p_plan text,
 p_student_limit integer,p_material_limit integer,p_storage_alert_bytes bigint,p_admin_note text,p_trial_ends_on date
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE old_row public.platform_teacher_controls%ROWTYPE; new_row public.platform_teacher_controls%ROWTYPE; prior_status text; reason text:=COALESCE(trim(p_reason),'');
BEGIN
 IF NOT public.platform_admin_is_admin() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF p_teacher_id IS NULL OR p_teacher_id=auth.uid() OR EXISTS(SELECT 1 FROM public.platform_admins WHERE user_id=p_teacher_id) THEN RAISE EXCEPTION 'Administrator accounts are protected' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_teacher_id) THEN RAISE EXCEPTION 'Teacher not found' USING ERRCODE='22023'; END IF;
 IF p_access_status IS NULL OR p_access_status NOT IN ('active','paused','blocked') OR p_plan IS NULL OR p_plan NOT IN ('free','beta','custom','demo','paid') OR p_student_limit IS NULL OR p_student_limit NOT BETWEEN 0 AND 100000 OR p_material_limit NOT BETWEEN 0 AND 100000 OR p_storage_alert_bytes NOT BETWEEN 1 AND 1048576000000 OR char_length(reason)>500 OR char_length(COALESCE(p_admin_note,''))>4000 THEN RAISE EXCEPTION 'Invalid account settings' USING ERRCODE='22023'; END IF;
 IF (p_access_status<>'paused' AND p_pause_until IS NOT NULL) OR (p_pause_until IS NOT NULL AND p_pause_until<=now()) THEN RAISE EXCEPTION 'Invalid pause end' USING ERRCODE='22023'; END IF;
 -- Same lock as student quota, and the material quota lock. Serializes edits
 -- with concurrent inserts; does not remove existing rows above a lower limit.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_teacher_id::text,0));
 PERFORM pg_advisory_xact_lock(hashtextextended('pp-material-limit:'||p_teacher_id::text,0));
 SELECT * INTO old_row FROM public.platform_teacher_controls WHERE teacher_id=p_teacher_id FOR UPDATE;
 prior_status:=COALESCE(old_row.access_status,'active');
 IF (p_access_status<>prior_status OR p_access_status<>'active') AND reason='' THEN RAISE EXCEPTION 'A reason is required' USING ERRCODE='22023'; END IF;
 INSERT INTO public.platform_teacher_controls(teacher_id,access_status,pause_until,access_reason,plan,student_limit,material_limit,storage_alert_bytes,admin_note,trial_ends_on,updated_at)
 VALUES(p_teacher_id,p_access_status,p_pause_until,reason,p_plan,p_student_limit,p_material_limit,p_storage_alert_bytes,COALESCE(p_admin_note,''),p_trial_ends_on,now())
 ON CONFLICT(teacher_id) DO UPDATE SET access_status=EXCLUDED.access_status,pause_until=EXCLUDED.pause_until,access_reason=EXCLUDED.access_reason,plan=EXCLUDED.plan,student_limit=EXCLUDED.student_limit,material_limit=EXCLUDED.material_limit,storage_alert_bytes=EXCLUDED.storage_alert_bytes,admin_note=EXCLUDED.admin_note,trial_ends_on=EXCLUDED.trial_ends_on,updated_at=EXCLUDED.updated_at
 RETURNING * INTO new_row;
 INSERT INTO public.platform_admin_audit(actor_id,teacher_id,action,reason,before_state,after_state)
 VALUES(auth.uid(),p_teacher_id,CASE WHEN prior_status<>p_access_status THEN 'access:'||prior_status||'→'||p_access_status ELSE 'settings' END,reason,to_jsonb(old_row)-'admin_note',to_jsonb(new_row)-'admin_note');
 RETURN jsonb_build_object('ok',true,'access_status',new_row.access_status);
END $$;
REVOKE ALL ON FUNCTION public.platform_admin_update_teacher(uuid,text,timestamptz,text,text,integer,integer,bigint,text,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_admin_update_teacher(uuid,text,timestamptz,text,text,integer,integer,bigint,text,date) TO authenticated;

-- Older clients omit the field. Preserve it under the same per-teacher lock.
CREATE OR REPLACE FUNCTION public.platform_admin_update_teacher(
 p_teacher_id uuid,p_access_status text,p_pause_until timestamptz,p_reason text,p_plan text,
 p_student_limit integer,p_material_limit integer,p_storage_alert_bytes bigint,p_admin_note text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF NOT public.platform_admin_is_admin() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_teacher_id::text,0));
 RETURN public.platform_admin_update_teacher(p_teacher_id,p_access_status,p_pause_until,p_reason,p_plan,
   p_student_limit,p_material_limit,p_storage_alert_bytes,p_admin_note,
   (SELECT trial_ends_on FROM public.platform_teacher_controls WHERE teacher_id=p_teacher_id));
END $$;
REVOKE ALL ON FUNCTION public.platform_admin_update_teacher(uuid,text,timestamptz,text,text,integer,integer,bigint,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_admin_update_teacher(uuid,text,timestamptz,text,text,integer,integer,bigint,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_admin_teacher_history(p_teacher_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF NOT public.platform_admin_is_admin() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 RETURN COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC,x.id) FROM
  (SELECT id,actor_id,action,reason,created_at,before_state,after_state FROM public.platform_admin_audit WHERE teacher_id=p_teacher_id ORDER BY created_at DESC,id LIMIT 100) x),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.platform_admin_teacher_history(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_admin_teacher_history(uuid) TO authenticated;

-- Preserve the existing free student limit (10); only explicit admin overrides
-- change it. Existing archived/active students are not altered.
CREATE OR REPLACE FUNCTION public.enforce_teacher_student_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE active_count bigint; maximum integer;
BEGIN
 IF new.teacher_id IS NULL OR new.archived IS TRUE THEN RETURN new; END IF;
 IF tg_op='UPDATE' AND new.teacher_id IS NOT DISTINCT FROM old.teacher_id AND old.archived IS NOT TRUE THEN RETURN new; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(new.teacher_id::text,0));
 SELECT COALESCE((SELECT student_limit FROM public.platform_teacher_controls WHERE teacher_id=new.teacher_id),10) INTO maximum;
 SELECT count(*) INTO active_count FROM public.students s WHERE s.teacher_id=new.teacher_id AND s.archived IS NOT TRUE AND (tg_op<>'UPDATE' OR s.id<>old.id);
 IF active_count>=maximum THEN RAISE EXCEPTION 'FREE_STUDENT_LIMIT_REACHED' USING ERRCODE='23514',HINT='The account active-student limit has been reached.'; END IF;
 RETURN new;
END $$;
DROP TRIGGER IF EXISTS enforce_teacher_student_limit ON public.students;
CREATE TRIGGER enforce_teacher_student_limit BEFORE INSERT OR UPDATE OF teacher_id,archived ON public.students FOR EACH ROW EXECUTE FUNCTION public.enforce_teacher_student_limit();

CREATE OR REPLACE FUNCTION public.enforce_platform_material_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE maximum integer; used bigint;
BEGIN
 IF new.teacher_id IS NULL OR (tg_op='UPDATE' AND new.teacher_id IS NOT DISTINCT FROM old.teacher_id) THEN RETURN new; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('pp-material-limit:'||new.teacher_id::text,0));
 SELECT material_limit INTO maximum FROM public.platform_teacher_controls WHERE teacher_id=new.teacher_id;
 IF maximum IS NULL THEN RETURN new; END IF;
 SELECT count(*) INTO used FROM public.teaching_lesson_plans WHERE teacher_id=new.teacher_id;
 IF used>=maximum THEN RAISE EXCEPTION 'MATERIAL_LIMIT_REACHED' USING ERRCODE='23514'; END IF;
 RETURN new;
END $$;
DROP TRIGGER IF EXISTS pp_platform_material_limit ON public.teaching_lesson_plans;
CREATE TRIGGER pp_platform_material_limit BEFORE INSERT OR UPDATE OF teacher_id ON public.teaching_lesson_plans FOR EACH ROW EXECUTE FUNCTION public.enforce_platform_material_limit();

-- PostgREST applies this BEFORE every request, including SECURITY DEFINER RPCs
-- which bypass row policies. Never silently replace another project's hook.
CREATE OR REPLACE FUNCTION public.platform_guard_data_api()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE mode text; method text:=upper(COALESCE(current_setting('request.method',true),'')); path text:=COALESCE(current_setting('request.path',true),''); is_rpc boolean; rpc_name text;
BEGIN
 IF auth.uid() IS NULL OR auth.role() IS DISTINCT FROM 'authenticated' THEN RETURN; END IF;
 mode:=public.platform_teacher_access_mode();IF mode='active' THEN RETURN; END IF;
 is_rpc:=path ~ '(^|/)rpc/';
 -- Use a strict terminal name; reject unknown routes and mutating RPCs.
 rpc_name:=CASE WHEN path ~ '(^|/)rpc/[^/]+$' THEN substring(path from '[^/]+$') ELSE '' END;
 IF rpc_name='get_platform_access_state' THEN RETURN; END IF;
 IF mode='blocked' THEN RAISE EXCEPTION 'TEACHER_ACCOUNT_BLOCKED' USING ERRCODE='42501'; END IF;
 IF mode='paused' THEN
  IF method IN ('GET','HEAD') AND NOT is_rpc AND path<>'' THEN RETURN; END IF;
  IF is_rpc AND rpc_name IN ('record_teacher_activity','platform_admin_is_admin') THEN RETURN; END IF;
  RAISE EXCEPTION 'TEACHER_ACCOUNT_PAUSED' USING ERRCODE='42501';
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.platform_guard_data_api() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_guard_data_api() TO authenticated,anon,service_role;

DO $$
BEGIN
 IF EXISTS(
  SELECT 1 FROM pg_catalog.pg_db_role_setting d CROSS JOIN LATERAL unnest(d.setconfig) AS cfg(setting)
  WHERE d.setrole IN (0,(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='authenticator'))
   AND d.setdatabase IN (0,(SELECT oid FROM pg_catalog.pg_database WHERE datname=current_database()))
   AND cfg.setting LIKE 'pgrst.db_pre_request=%' AND cfg.setting<>'pgrst.db_pre_request=public.platform_guard_data_api'
 ) THEN RAISE EXCEPTION 'Existing PostgREST pre-request hook: review and compose it before installing admin restrictions'; END IF;
END $$;
ALTER ROLE authenticator SET pgrst.db_pre_request='public.platform_guard_data_api';

-- Restrictive policies are ANDed with, not replacements for, existing tenant
-- policies. Cover all current RLS-enabled public tables and Storage, and the
-- existing private Realtime authorization table. Anonymous student RPCs and
-- trusted service/background work remain governed by their existing rules.
DO $$
DECLARE r record;
BEGIN
 FOR r IN
  SELECT n.nspname schema_name,c.relname table_name FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
  WHERE c.relkind IN ('r','p') AND c.relrowsecurity
  AND ((n.nspname='public' AND c.relname NOT IN ('platform_admins','platform_teacher_controls','platform_admin_audit','platform_teacher_invites'))
       OR (n.nspname='storage' AND c.relname='objects')
       OR (n.nspname='realtime' AND c.relname='messages'))
 LOOP
  EXECUTE format('DROP POLICY IF EXISTS pp_platform_access_read ON %I.%I',r.schema_name,r.table_name);
  EXECUTE format('DROP POLICY IF EXISTS pp_platform_access_insert ON %I.%I',r.schema_name,r.table_name);
  EXECUTE format('DROP POLICY IF EXISTS pp_platform_access_update ON %I.%I',r.schema_name,r.table_name);
  EXECUTE format('DROP POLICY IF EXISTS pp_platform_access_delete ON %I.%I',r.schema_name,r.table_name);
  EXECUTE format('CREATE POLICY pp_platform_access_read ON %I.%I AS RESTRICTIVE FOR SELECT TO authenticated USING ((SELECT public.platform_teacher_access_mode())<>''blocked'')',r.schema_name,r.table_name);
  EXECUTE format('CREATE POLICY pp_platform_access_insert ON %I.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((SELECT public.platform_teacher_access_mode())=''active'')',r.schema_name,r.table_name);
  EXECUTE format('CREATE POLICY pp_platform_access_update ON %I.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING ((SELECT public.platform_teacher_access_mode())=''active'') WITH CHECK ((SELECT public.platform_teacher_access_mode())=''active'')',r.schema_name,r.table_name);
  EXECUTE format('CREATE POLICY pp_platform_access_delete ON %I.%I AS RESTRICTIVE FOR DELETE TO authenticated USING ((SELECT public.platform_teacher_access_mode())=''active'')',r.schema_name,r.table_name);
 END LOOP;
END $$;

NOTIFY pgrst,'reload config';
NOTIFY pgrst,'reload schema';
COMMIT;
