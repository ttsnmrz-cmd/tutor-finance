# Apply pinned application schema additions to isolated synthetic staging only (#301).
$ErrorActionPreference='Stop'
if(-not (Get-Command docker -ErrorAction SilentlyContinue)){throw 'Docker CLI not found.'}
if(@(Get-ChildItem Env: | Where-Object {$_.Name -match '^(DOCKER_HOST|DOCKER_CONTEXT|PP_STAGE_.*|COMPOSE_.*)$'}).Count){throw 'Unexpected Docker, Compose or staging environment override.'}
$context=(& docker context show | Out-String).Trim()
if($LASTEXITCODE -ne 0){throw 'Cannot determine Docker context.'}
$endpoint=(& docker context inspect $context --format '{{.Endpoints.docker.Host}}' | Out-String).Trim()
if($LASTEXITCODE -ne 0 -or $endpoint -notmatch '^npipe:////\./pipe/(docker_engine|dockerDesktopLinuxEngine)$'){throw 'Only local Docker Desktop is supported.'}
$project='pp-full-staging'
$db='pp-full-staging-db-1'
$auth='pp-full-staging-auth-1'
$rest='pp-full-staging-rest-1'
$storage='pp-full-staging-storage-1'
$realtime='pp-full-staging-realtime-1'
$gateway='pp-full-staging-gateway-1'
$front='pp-full-staging-loopback'
$network='pp-full-staging-private'
$root=Join-Path $env:LOCALAPPDATA 'ProfiProfit\FullStaging'
$base=Join-Path $root 'compose.yml'
$envPath=Join-Path $root 'local.env'
$authEnv=Join-Path $root 'auth.env'
$overlay=Join-Path $root 'compose.auth.yml'
function Inspect([string[]]$Arguments){
  $raw=& docker @Arguments
  if($LASTEXITCODE -ne 0){throw 'Docker inspection failed.'}
  $objects=@(($raw -join [Environment]::NewLine) | ConvertFrom-Json)
  if($objects.Count -ne 1){throw 'Unexpected Docker inspection result.'}
  return $objects[0]
}
function Assert-LocalContainer($c,[string]$service,[string]$image){
  $nets=@($c.NetworkSettings.Networks.PSObject.Properties.Name)
  if($c.Config.Labels.'com.docker.compose.project' -cne $project -or $c.Config.Labels.'com.docker.compose.service' -cne $service -or $c.Config.Image -cne $image -or $nets.Count -ne 1 -or $nets[0] -cne $network -or $c.HostConfig.Privileged -or $c.HostConfig.PublishAllPorts){throw 'Container ownership or isolation check failed.'}
}
foreach($path in @($base,$envPath)){if(-not(Test-Path -LiteralPath $path -PathType Leaf)){throw 'Original full staging configuration missing.'}}
if([IO.File]::ReadAllText($envPath).Trim() -cnotmatch '^PP_STAGE_DB_PASSWORD=[0-9a-f]{64}$'){throw 'Unexpected local database environment file.'}
$n=Inspect @('network','inspect',$network)
if($n.Internal -ne $true -or $n.Labels.'com.docker.compose.project' -cne $project -or $n.Labels.'com.docker.compose.network' -cne 'private'){throw 'Network isolation failed.'}
foreach($peer in $n.Containers.PSObject.Properties.Value){if($peer.Name -cnotin @($db,$auth,$rest,$storage,$realtime,$gateway)){throw 'Unexpected staging network peer.'}}
$c=Inspect @('inspect','--type','container',$db)
Assert-LocalContainer $c 'db' 'public.ecr.aws/supabase/postgres:17.12.0.002'
if(-not $c.State.Running -or $c.State.Health.Status -cne 'healthy' -or ($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0)){throw 'Database is not healthy or has a published port.'}
$m=@($c.Mounts | Where-Object {$_.Destination -eq '/var/lib/postgresql/data'})
if($m.Count -ne 1 -or $m[0].Type -cne 'volume' -or $m[0].Name -cne 'pp-full-staging-db-data'){throw 'Unexpected database volume.'}
Remove-Variable c

$c=Inspect @('inspect','--type','container',$auth)
Assert-LocalContainer $c 'auth' 'public.ecr.aws/supabase/gotrue:v2.198.0'
if(-not $c.State.Running -or ($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0)){throw 'Auth is not internal-only and running.'}
if(-not(Test-Path -LiteralPath $authEnv)){throw 'Local Auth environment missing.'}
$keyLine=[IO.File]::ReadAllText($authEnv).Trim()
if($keyLine -cnotmatch '^PP_STAGE_JWT_SECRET=[0-9a-f]{96}$'){throw 'Invalid local JWT configuration.'}
$key=$keyLine.Substring('PP_STAGE_JWT_SECRET='.Length)
if($c.Config.Env -cnotcontains "GOTRUE_JWT_SECRET=$key" -or $c.Config.Env -cnotcontains 'GOTRUE_DISABLE_SIGNUP=true' -or -not(@($c.Config.Env | Where-Object {$_ -cmatch '^GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin:[0-9a-f]{64}@db:5432/postgres$'}).Count -eq 1)){throw 'Unexpected Auth configuration.'}
Remove-Variable c,keyLine
function SqlRead([string]$sql){
  $raw=$sql | & docker exec -i -u postgres $db psql -d postgres -U supabase_admin -XqAt -v ON_ERROR_STOP=1
  if($LASTEXITCODE -ne 0){throw 'Local database read failed.'}
  return ($raw -join [Environment]::NewLine)
}
$gate=SqlRead @'
BEGIN READ ONLY;
SELECT jsonb_build_object('cron',current_setting('cron.launch_active_jobs',true),
 'pg_net',EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net'),
 'tables',(SELECT count(*) FROM pg_tables WHERE schemaname='public'),
 'unexpected_users',(SELECT count(*) FROM auth.users WHERE email IS NULL OR email NOT IN ('teacher-a@example.invalid','teacher-b@example.invalid')));
ROLLBACK;
'@
$g=$gate | ConvertFrom-Json
if($g.cron -cne 'off' -or $g.pg_net -ne $false -or $g.tables -ne 48 -or $g.unexpected_users -ne 0){throw 'Database gate failed; no users created.'}

foreach($spec in @(@{name=$rest;service='rest';image='public.ecr.aws/supabase/postgrest:v16.6'},@{name=$storage;service='storage';image='public.ecr.aws/supabase/storage-api:v1.98.8'},@{name=$realtime;service='realtime';image='supabase/realtime:v2.177.1'})){
  $c=Inspect @('inspect','--type','container',$spec.name)
  Assert-LocalContainer $c $spec.service $spec.image
  if(-not $c.State.Running -or ($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0)){throw 'Existing service isolation failed.'}
  Remove-Variable c
}
if([int](SqlRead 'SELECT count(*) FROM auth.users;') -ne 2){throw 'Expected exactly two synthetic Auth users.'}


$sql=@'
BEGIN;
DO $$
BEGIN
 IF current_setting('cron.launch_active_jobs',true) IS DISTINCT FROM 'off'
 OR EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net')
 OR (SELECT count(*) FROM auth.users)<>2
 OR (SELECT count(*) FROM auth.users WHERE email IN ('teacher-a@example.invalid','teacher-b@example.invalid'))<>2
 OR (SELECT count(*) FROM public.students)<>2
 OR EXISTS(SELECT 1 FROM public.platform_admins)
 OR to_regclass('storage.objects') IS NULL
 OR to_regclass('public.lesson_feedback') IS NOT NULL
 OR to_regclass('system_health_private.observations') IS NOT NULL
 OR to_regprocedure('public.get_platform_admin_directory_v1()') IS NOT NULL
 OR to_regprocedure('public.get_platform_system_health()') IS NOT NULL
 OR to_regprocedure('public.pp_strip_private_material_notes(jsonb)') IS NOT NULL
 OR to_regprocedure('public.finish_due_snapshot_sessions(timestamptz)') IS NOT NULL
 OR to_regprocedure('public.get_snapshot_progress_with_status(uuid,uuid,uuid,uuid)') IS NULL
 THEN RAISE EXCEPTION 'Unexpected staging baseline; no migration performed'; END IF;
END $$;
-- Source: 530314887d3d437e93fb39fa04c1c4618efd8a1c/legacy/supabase/drafts/20261203_lesson_feedback.sql
-- Draft only. Verify against a local/staging copy of the actual production schema.

CREATE TABLE public.lesson_feedback (
 lesson_id bigint PRIMARY KEY REFERENCES public.lessons(id) ON DELETE CASCADE,
 teacher_id uuid NOT NULL REFERENCES auth.users(id),
 outcome text NOT NULL CHECK(outcome IN ('completed_as_planned','partially_completed','changed_lesson_plan')),
 teacher_feedback text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lesson_feedback_teacher_idx ON public.lesson_feedback(teacher_id);
ALTER TABLE public.lesson_feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lesson_feedback FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.lesson_feedback TO authenticated;
-- Shared eligibility for the teacher UI and write policies. Definer checks the
-- owning teacher and account state explicitly, including hidden live sessions. A conducted
-- non-Classroom lesson is eligible; a Classroom lesson must have a genuinely
-- completed session with an end timestamp. Never close or backfill old sessions.
CREATE FUNCTION public.get_lesson_feedback_eligible_ids(p_lesson_ids bigint[])
RETURNS bigint[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(array_agg(l.id ORDER BY l.id),ARRAY[]::bigint[])
 FROM public.lessons l
 WHERE l.id=ANY(p_lesson_ids) AND l.teacher_id=(SELECT auth.uid())
   AND l.status='conducted'
   AND public.platform_teacher_access_mode()='active'
   AND NOT EXISTS (
     SELECT 1 FROM public.live_sessions s
     WHERE s.calendar_lesson_id=l.id AND s.teacher_id=l.teacher_id
       AND (s.status IS DISTINCT FROM 'completed' OR s.ended_at IS NULL)
   );
$$;
REVOKE ALL ON FUNCTION public.get_lesson_feedback_eligible_ids(bigint[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_lesson_feedback_eligible_ids(bigint[]) TO authenticated;
CREATE POLICY lesson_feedback_read ON public.lesson_feedback FOR SELECT TO authenticated
 USING(public.platform_teacher_access_mode()<>'blocked' AND teacher_id=(SELECT auth.uid()) AND EXISTS(SELECT 1 FROM public.lessons l WHERE l.id=lesson_feedback.lesson_id AND l.teacher_id=(SELECT auth.uid())));
CREATE POLICY lesson_feedback_insert ON public.lesson_feedback FOR INSERT TO authenticated
 WITH CHECK(teacher_id=(SELECT auth.uid()) AND lesson_feedback.lesson_id=ANY(public.get_lesson_feedback_eligible_ids(ARRAY[lesson_feedback.lesson_id])));
CREATE POLICY lesson_feedback_update ON public.lesson_feedback FOR UPDATE TO authenticated
 USING(public.platform_teacher_access_mode()<>'blocked' AND teacher_id=(SELECT auth.uid()) AND EXISTS(SELECT 1 FROM public.lessons l WHERE l.id=lesson_feedback.lesson_id AND l.teacher_id=(SELECT auth.uid())))
 WITH CHECK(teacher_id=(SELECT auth.uid()) AND lesson_feedback.lesson_id=ANY(public.get_lesson_feedback_eligible_ids(ARRAY[lesson_feedback.lesson_id])));
-- Historical title fallback: immutable session snapshot or version only, never current Builder draft.
CREATE FUNCTION public.get_lesson_feedback_material_title(p_lesson_id bigint)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(nullif(m.body->>'title',''),nullif(v.body->>'title',''))
 FROM public.lessons l
 JOIN public.live_sessions s ON s.calendar_lesson_id=l.id AND s.teacher_id=l.teacher_id
 LEFT JOIN public.live_material_snapshots m ON m.session_id=s.id AND m.id=s.material_snapshot_id AND m.teacher_id=s.teacher_id
 LEFT JOIN public.teaching_lesson_versions v ON v.id=s.material_version_id AND v.teacher_id=s.teacher_id
 WHERE l.id=p_lesson_id AND l.teacher_id=auth.uid() AND public.platform_teacher_access_mode()<>'blocked' AND s.status='completed' AND s.ended_at IS NOT NULL
 ORDER BY s.updated_at DESC NULLS LAST,s.id LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_lesson_feedback_material_title(bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_lesson_feedback_material_title(bigint) TO authenticated;
NOTIFY pgrst,'reload schema';



-- Source: 530314887d3d437e93fb39fa04c1c4618efd8a1c/legacy/supabase/drafts/20261204_student_material_private_notes.sql
-- DRAFT ONLY. Do not apply to production until staged and explicitly approved.
-- Based on owner-supplied pg_get_functiondef output, 2026-12-04.
-- Preserve all existing authorization, grading, grants and conditional read wrappers.
-- Import-only metadata (including unresolved note-only media requests) is never part of student presentation. Actual media paths in visible content are retained.

CREATE FUNCTION public.pp_strip_private_material_notes(p_value jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE STRICT SET search_path='' AS $$
DECLARE result jsonb; kind text:=jsonb_typeof(p_value); serialized text;
BEGIN
 -- JSONB serializes these ASCII object keys literally, immediately followed by a colon.
 -- A textual match inside a string may cause extra work, never skip a private key.
 -- Serialize once; literal searches avoid the regular expression engine.
 IF kind NOT IN ('object','array') THEN RETURN p_value; END IF;
 serialized:=p_value::text;
 IF strpos(serialized,'"teacherNote":')=0
    AND strpos(serialized,'"teacherNotes":')=0
    AND strpos(serialized,'"privateNotes":')=0
    AND strpos(serialized,'"typeConversionBackups":')=0
    AND strpos(serialized,'"mediaRequests":')=0
    AND strpos(serialized,'"inlineMediaSources":')=0
    AND strpos(serialized,'"exchangeFiles":')=0 THEN
  RETURN p_value;
 END IF;
 CASE kind
 WHEN 'object' THEN
  SELECT coalesce(jsonb_object_agg(k,public.pp_strip_private_material_notes(v)),'{}'::jsonb)
   INTO result FROM jsonb_each(p_value) AS e(k,v)
   WHERE k NOT IN ('teacherNote','teacherNotes','privateNotes','typeConversionBackups','mediaRequests','inlineMediaSources','exchangeFiles');
 WHEN 'array' THEN
  SELECT coalesce(jsonb_agg(public.pp_strip_private_material_notes(v) ORDER BY ord),'[]'::jsonb)
   INTO result FROM jsonb_array_elements(p_value) WITH ORDINALITY AS e(v,ord);
 ELSE RETURN p_value;
 END CASE;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.pp_strip_private_material_notes(jsonb) FROM PUBLIC,anon,authenticated;

-- Patch only the returned plan expression, leaving all other source text unchanged.
-- Fail closed if either reader no longer has the inspected source shape or owner.
DO $$
DECLARE
 target regprocedure; original text; patched text; opening text; closing text;
 owner_oid oid; is_definer boolean;
BEGIN
 FOR target,opening,closing IN
  SELECT * FROM (VALUES
   ('public.get_public_student_lesson_material(uuid,bigint)'::regprocedure,
    $s$'plan',jsonb_set(src.body-'teacherNote'-'privateNotes'$s$,
    $s$ ),'[]'::jsonb)))
 FROM public.live_sessions s$s$),
   ('public.get_public_student_homework_material(uuid,uuid)'::regprocedure,
    $s$'plan', jsonb_set(
        h.material_snapshot - 'teacherNote' - 'privateNotes'$s$,
    $s$    )
 )
 FROM public.homework_assignments h$s$)
  ) AS targets(signature,open_anchor,close_anchor)
 LOOP
  SELECT p.proowner,p.prosecdef INTO STRICT owner_oid,is_definer FROM pg_proc p WHERE p.oid=target;
  IF NOT is_definer OR owner_oid<>(SELECT oid FROM pg_roles WHERE rolname=current_user) THEN
   RAISE EXCEPTION 'Unexpected reader owner/security: %',target;
  END IF;
  original:=replace(pg_get_functiondef(target),chr(13),'');
  opening:=replace(opening,chr(13),'');
  closing:=replace(closing,chr(13),'');
  IF (length(original)-length(replace(original,opening,'')))<>length(opening)
     OR (length(original)-length(replace(original,closing,'')))<>length(closing)
     OR strpos(original,'pp_strip_private_material_notes')>0 THEN
   RAISE EXCEPTION 'Reader source changed; re-inspect before patching %',target;
  END IF;
  patched:=replace(original,opening,replace(opening,'jsonb_set(','public.pp_strip_private_material_notes(jsonb_set('));
  -- Insert the matching close paren immediately before the outer jsonb_build_object close.
  IF target='public.get_public_student_lesson_material(uuid,bigint)'::regprocedure THEN
   patched:=replace(patched,closing,replace(closing,$s$),'[]'::jsonb)))$s$,$s$),'[]'::jsonb))))$s$));
  ELSE
   patched:=replace(patched,closing,overlay(closing placing '))' from strpos(closing,')') for 1));
  END IF;
  IF patched=original OR strpos(patched,'public.pp_strip_private_material_notes(jsonb_set(')=0 THEN
   RAISE EXCEPTION 'Patch failed: %',target;
  END IF;
  EXECUTE patched;
 END LOOP;
END $$;
NOTIFY pgrst,'reload schema';



-- Source: 530314887d3d437e93fb39fa04c1c4618efd8a1c/legacy/supabase/drafts/20261205_platform_admin_directory.sql
-- Additive read-only administration directory. Review and test on staging first.
-- Existing role assignments, RLS, teacher controls and dashboard v2 remain unchanged.

CREATE OR REPLACE FUNCTION public.get_platform_admin_directory_v1()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF NOT public.platform_admin_is_admin() THEN
  RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501';
 END IF;
 RETURN jsonb_build_object(
  'version',1,
  'administrators',COALESCE((
   SELECT jsonb_agg(jsonb_build_object(
    'id',u.id,'email',u.email,
    'name',COALESCE(NULLIF(trim(p.name),''),NULLIF(trim(u.raw_user_meta_data->>'full_name'),''),NULLIF(trim(u.raw_user_meta_data->>'name'),'')),
    'admin_since',a.created_at,
    'last_seen_at',GREATEST(t.last_seen_at,u.last_sign_in_at)
   ) ORDER BY a.created_at,u.id)
   FROM public.platform_admins a
   JOIN auth.users u ON u.id=a.user_id
   LEFT JOIN public.profiles p ON p.id=u.id
   LEFT JOIN public.platform_teacher_activity t ON t.user_id=u.id
  ),'[]'::jsonb),
  'resources',jsonb_build_object(
   'active_students',(SELECT count(*) FROM public.students WHERE archived IS NOT TRUE),
   'materials',(SELECT count(*) FROM public.teaching_lesson_plans)
  ) || (
   SELECT jsonb_build_object(
    'classroom_file_count',count(*),
    'classroom_unknown_files',count(*) FILTER(WHERE bytes IS NULL),
    'classroom_storage_bytes',CASE WHEN count(*) FILTER(WHERE bytes IS NULL)>0 THEN NULL ELSE COALESCE(sum(bytes),0) END
   )
   FROM (
    SELECT CASE WHEN (metadata->>'size') ~ '^[0-9]{1,18}$' THEN (metadata->>'size')::numeric END bytes
    FROM storage.objects WHERE bucket_id IN ('classroom-images','classroom-media')
   ) files
  )
 );
END $$;
REVOKE ALL ON FUNCTION public.get_platform_admin_directory_v1() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.get_platform_admin_directory_v1() TO authenticated;
NOTIFY pgrst,'reload schema';



-- Source: 530314887d3d437e93fb39fa04c1c4618efd8a1c/legacy/supabase/drafts/20261205_system_health.sql


CREATE SCHEMA IF NOT EXISTS system_health_private;
REVOKE ALL ON SCHEMA system_health_private FROM PUBLIC, anon, authenticated;

-- Only the platform operator can load a snapshot. No new login or writer is granted.
CREATE TABLE system_health_private.observations (
    metric text PRIMARY KEY CHECK (metric IN (
        'database_billing', 'storage_billing', 'egress_uncached', 'egress_cached', 'logs_ingest', 'edge_invocations',
        'realtime_messages', 'rest_requests', 'realtime_requests', 'errors_5xx',
        'backup_database', 'backup_weekly', 'backup_restore', 'fair_use'
    )),
    measured_at timestamptz NOT NULL,
    value numeric CHECK (value >= 0),
    quota numeric CHECK (quota > 0),
    reset_at timestamptz,
    event_at timestamptz
);
ALTER TABLE system_health_private.observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE system_health_private.observations FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.get_platform_system_health()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    object_bytes numeric;
    object_count bigint;
    sized_count bigint;
BEGIN
    IF public.platform_admin_is_admin() IS NOT TRUE THEN
        RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
    END IF;

    SELECT count(*),
           count(*) FILTER (WHERE metadata->>'size' ~ '^[0-9]{1,18}$'),
           sum(CASE WHEN metadata->>'size' ~ '^[0-9]{1,18}$'
                    THEN (metadata->>'size')::numeric END)
      INTO object_count, sized_count, object_bytes
      FROM storage.objects;

    RETURN jsonb_build_object(
        'measured_at', statement_timestamp(),
        'database_bytes', pg_database_size(current_database()),
        'storage_bytes', CASE WHEN object_count=sized_count THEN coalesce(object_bytes, 0) END,
        'storage_objects', object_count,
        'storage_sized_objects', sized_count,
        'observations', coalesce((
            SELECT jsonb_object_agg(metric, jsonb_build_object(
                'measured_at', measured_at, 'value', value, 'quota', quota,
                'reset_at', reset_at, 'event_at', event_at
            ))
            FROM system_health_private.observations
        ), '{}'::jsonb)
    );
END;
$$;
REVOKE ALL ON FUNCTION public.get_platform_system_health() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_platform_system_health() TO authenticated;
NOTIFY pgrst, 'reload schema';



-- Source: 530314887d3d437e93fb39fa04c1c4618efd8a1c/legacy/supabase/migrations/20261204_schedule_snapshot_finish.sql


CREATE OR REPLACE FUNCTION public.finish_due_snapshot_sessions(p_started_since timestamptz)
RETURNS void LANGUAGE sql SET search_path='' AS $$
 UPDATE public.live_sessions s
 SET status='completed', ended_at=coalesce(s.ended_at,now()), updated_at=now()
 FROM public.lessons l
 JOIN pg_catalog.pg_timezone_names tz ON tz.name=l.timezone
 WHERE l.id=s.calendar_lesson_id AND l.teacher_id=s.teacher_id
   AND s.status='active' AND s.material_snapshot_id IS NOT NULL
   AND s.started_at>=p_started_since
   AND l.status IN ('pending','conducted')
   AND CASE WHEN l.time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
            THEN ((l.date + l.time::time) AT TIME ZONE tz.name)
                 + make_interval(mins => l.duration+15) <= now()
       END;
$$;
REVOKE ALL ON FUNCTION public.finish_due_snapshot_sessions(timestamptz)
 FROM PUBLIC,anon,authenticated;

-- Only sessions started after activation are eligible. Schedule during a gap
-- between lessons so the first run does not close historical active rows.
-- Local staging intentionally does not schedule jobs.
NOTIFY pgrst, 'reload schema';


-- Staging verification, before commit.
DO $$
DECLARE r text;
BEGIN
 IF current_setting('cron.launch_active_jobs',true) IS DISTINCT FROM 'off'
 OR EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net')
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='public.lesson_feedback'::regclass AND relrowsecurity)
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='system_health_private.observations'::regclass AND relrowsecurity)
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='lesson_feedback')<>3
 OR EXISTS(SELECT 1 FROM public.lesson_feedback)
 OR EXISTS(SELECT 1 FROM system_health_private.observations)
 OR EXISTS(SELECT 1 FROM public.platform_admins)
 OR public.pp_strip_private_material_notes('{"teacherNote":"hidden","blocks":[{"privateNotes":"hidden","visible":"keep","items":[{"teacherNotes":"hidden","text":"keep"}]}],"mediaRequests":[]}'::jsonb)
 IS DISTINCT FROM '{"blocks":[{"visible":"keep","items":[{"text":"keep"}]}]}'::jsonb
 OR strpos(pg_get_functiondef('public.get_public_student_lesson_material(uuid,bigint)'::regprocedure),'public.pp_strip_private_material_notes(jsonb_set(')=0
 OR strpos(pg_get_functiondef('public.get_public_student_homework_material(uuid,uuid)'::regprocedure),'public.pp_strip_private_material_notes(jsonb_set(')=0
 THEN RAISE EXCEPTION 'Schema verification failed'; END IF;
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
  IF has_schema_privilege(r,'system_health_private','USAGE')
  OR has_table_privilege(r,'system_health_private.observations','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
  OR has_function_privilege(r,'public.finish_due_snapshot_sessions(timestamptz)','EXECUTE')
  OR has_function_privilege(r,'public.pp_strip_private_material_notes(jsonb)','EXECUTE')
  THEN RAISE EXCEPTION 'Unexpected client permission'; END IF;
 END LOOP;
 IF has_table_privilege('anon','public.lesson_feedback','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 OR has_function_privilege('anon','public.get_platform_admin_directory_v1()','EXECUTE')
 OR has_function_privilege('anon','public.get_platform_system_health()','EXECUTE')
 OR NOT has_function_privilege('authenticated','public.get_platform_admin_directory_v1()','EXECUTE')
 OR NOT has_function_privilege('authenticated','public.get_platform_system_health()','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected client grant'; END IF;
END $$;
SELECT set_config('pp_stage.teacher',(SELECT id::text FROM auth.users WHERE email='teacher-a@example.invalid'),true) IS NOT NULL;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',current_setting('pp_stage.teacher'),true) IS NOT NULL;
SELECT set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('pp_stage.teacher'),'role','authenticated')::text,true) IS NOT NULL;
DO $$
BEGIN
 IF auth.uid() IS DISTINCT FROM current_setting('pp_stage.teacher')::uuid THEN RAISE EXCEPTION 'Teacher identity test failed'; END IF;
 BEGIN
  PERFORM public.get_platform_admin_directory_v1();
  RAISE EXCEPTION 'Non-admin directory access accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
  PERFORM public.get_platform_system_health();
  RAISE EXCEPTION 'Non-admin system health access accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;
NOTIFY pgrst,'reload schema';
COMMIT;
'@
$result=@($sql | & docker exec -i -u postgres $db psql -d postgres -U supabase_admin -XqAt -v ON_ERROR_STOP=1)
if($LASTEXITCODE -ne 0){throw 'Local schema upgrade failed. Transaction not committed; do not retry before review.'}
$verify=SqlRead @'
SELECT jsonb_build_object(
 'lesson_feedback',to_regclass('public.lesson_feedback') IS NOT NULL,
 'system_health',to_regclass('system_health_private.observations') IS NOT NULL,
 'admin_directory',to_regprocedure('public.get_platform_admin_directory_v1()') IS NOT NULL,
 'private_notes_filter',to_regprocedure('public.pp_strip_private_material_notes(jsonb)') IS NOT NULL,
 'progress_status',to_regprocedure('public.get_snapshot_progress_with_status(uuid,uuid,uuid,uuid)') IS NOT NULL,
 'auto_finish',to_regprocedure('public.finish_due_snapshot_sessions(timestamptz)') IS NOT NULL,
 'admins',(SELECT count(*) FROM public.platform_admins),
 'cron',current_setting('cron.launch_active_jobs',true)
);
'@
$check=$verify | ConvertFrom-Json
Write-Output ($check | ConvertTo-Json)
if(-not($check.lesson_feedback -and $check.system_health -and $check.admin_directory -and $check.private_notes_filter -and $check.progress_status -and $check.auto_finish) -or $check.admins -ne 0 -or $check.cron -cne 'off'){throw 'Final schema verification failed.'}
Write-Output 'PASS: five local schema additions, private-note filtering, RLS/grants and non-admin RPC denial.'
Write-Output 'Cron remains off; auto-finish function installed but not scheduled. No admin created. Gateway app routes remain disabled.'
