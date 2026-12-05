# Install private Realtime authorization on the isolated local staging database (#301).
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
foreach($peer in $n.Containers.PSObject.Properties.Value){if($peer.Name -cnotin @($db,$auth,$rest,$storage,$realtime)){throw 'Unexpected staging network peer.'}}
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
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('realtime.messages') AND relrowsecurity)
 OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='realtime' AND tablename='messages'
   AND policyname NOT IN ('pp_student_realtime_receive','pp_teacher_realtime_receive','pp_teacher_realtime_send'))
 OR (SELECT count(*) FROM auth.users WHERE email IN ('teacher-a@example.invalid','teacher-b@example.invalid'))<>2
 OR (SELECT count(*) FROM public.students)<>2
 THEN RAISE EXCEPTION 'Unexpected local Realtime prerequisites'; END IF;
END $$;
ALTER TABLE public.live_realtime_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_realtime_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_realtime_channels,public.live_realtime_rate_limits FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION
 public.can_access_teacher_realtime(text),
 public.can_receive_student_realtime(text),
 public.get_student_realtime_channel(uuid,uuid),
 public.send_student_realtime_event(uuid,uuid,jsonb),
 public.send_teacher_realtime_event(uuid,jsonb),
 public.send_teacher_realtime_event_to_student(uuid,uuid,jsonb),
 public.check_live_realtime_rate(uuid,uuid,text),
 public.validate_live_realtime_event(uuid,uuid,text,jsonb),
 public.revoke_inactive_session_realtime(),
 public.revoke_inactive_student_realtime(),
 public.revoke_student_realtime_channels(),
 public.resolve_student_portal_token(uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_teacher_realtime(text),
 public.send_teacher_realtime_event(uuid,jsonb),
 public.send_teacher_realtime_event_to_student(uuid,uuid,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_receive_student_realtime(text),
 public.get_student_realtime_channel(uuid,uuid),
 public.send_student_realtime_event(uuid,uuid,jsonb) TO anon,authenticated;
DROP POLICY IF EXISTS pp_teacher_realtime_send ON realtime.messages;
DROP POLICY IF EXISTS pp_teacher_realtime_receive ON realtime.messages;
DROP POLICY IF EXISTS pp_student_realtime_receive ON realtime.messages;
CREATE POLICY pp_teacher_realtime_receive ON realtime.messages FOR SELECT TO authenticated
 USING(extension='broadcast' AND public.can_access_teacher_realtime(realtime.topic()));
CREATE POLICY pp_student_realtime_receive ON realtime.messages FOR SELECT TO anon,authenticated
 USING(extension='broadcast' AND public.can_receive_student_realtime(realtime.topic()));
DO $$
DECLARE r text; t text; p text;
BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
  FOREACH t IN ARRAY ARRAY['live_realtime_channels','live_realtime_rate_limits'] LOOP
   FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
    IF has_table_privilege(r,'public.'||t,p) THEN RAISE EXCEPTION 'Internal table privilege remains'; END IF;
   END LOOP;
  END LOOP;
  FOREACH p IN ARRAY ARRAY['public.check_live_realtime_rate(uuid,uuid,text)','public.validate_live_realtime_event(uuid,uuid,text,jsonb)','public.revoke_inactive_session_realtime()','public.revoke_inactive_student_realtime()','public.revoke_student_realtime_channels()','public.resolve_student_portal_token(uuid)'] LOOP
   IF has_function_privilege(r,p,'EXECUTE') THEN RAISE EXCEPTION 'Internal RPC privilege remains'; END IF;
  END LOOP;
 END LOOP;
 IF has_function_privilege('anon','public.can_access_teacher_realtime(text)','EXECUTE')
 OR has_function_privilege('anon','public.send_teacher_realtime_event(uuid,jsonb)','EXECUTE')
 OR has_function_privilege('anon','public.send_teacher_realtime_event_to_student(uuid,uuid,jsonb)','EXECUTE')
 OR NOT has_function_privilege('authenticated','public.send_teacher_realtime_event(uuid,jsonb)','EXECUTE')
 OR NOT has_function_privilege('anon','public.get_student_realtime_channel(uuid,uuid)','EXECUTE')
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='realtime' AND tablename='messages')<>2
 OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='realtime' AND tablename='messages' AND cmd<>'SELECT')
 THEN RAISE EXCEPTION 'Realtime permission mismatch'; END IF;
END $$;
SAVEPOINT stage_test;
DO $$
DECLARE a uuid; b uuid; st uuid; lid bigint; sid uuid; tok uuid; topic text;
BEGIN
 SELECT id INTO STRICT a FROM auth.users WHERE email='teacher-a@example.invalid';
 SELECT id INTO STRICT b FROM auth.users WHERE email='teacher-b@example.invalid';
 SELECT id INTO STRICT st FROM public.students WHERE teacher_id=a AND NOT archived;
 INSERT INTO public.lessons(id,student,date,teacher_id,student_id,time,duration,timezone)
 OVERRIDING SYSTEM VALUE VALUES(-30101,'Stage Student A',current_date,a,st,'12:00',60,'UTC') RETURNING id INTO lid;
 INSERT INTO public.live_sessions(calendar_lesson_id,teacher_id,status,started_at)
 VALUES(lid,a,'active',now()) RETURNING id INTO sid;
 INSERT INTO public.live_session_participants(session_id,student_id) VALUES(sid,st);
 INSERT INTO public.student_portal_access(student_id,teacher_id)
 VALUES(st,a) ON CONFLICT(student_id) DO NOTHING;
 SELECT access_token INTO STRICT tok FROM public.student_portal_access WHERE student_id=st AND teacher_id=a;
 PERFORM set_config('pp_stage.a',a::text,true);
 PERFORM set_config('pp_stage.b',b::text,true);
 PERFORM set_config('pp_stage.sid',sid::text,true);
 PERFORM set_config('pp_stage.tok',tok::text,true);
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',current_setting('pp_stage.a'),true) IS NOT NULL;
SELECT set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('pp_stage.a'),'role','authenticated')::text,true) IS NOT NULL;
DO $$
BEGIN
 IF auth.uid() IS DISTINCT FROM current_setting('pp_stage.a')::uuid
 OR public.can_access_teacher_realtime('classroom-private:'||current_setting('pp_stage.sid')) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Owner teacher channel denied'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub',current_setting('pp_stage.b'),true) IS NOT NULL;
SELECT set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('pp_stage.b'),'role','authenticated')::text,true) IS NOT NULL;
DO $$
BEGIN
 IF auth.uid() IS DISTINCT FROM current_setting('pp_stage.b')::uuid
 OR public.can_access_teacher_realtime('classroom-private:'||current_setting('pp_stage.sid')) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Other teacher channel check failed'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true) IS NOT NULL;
SELECT set_config('request.jwt.claims','{"role":"anon"}',true) IS NOT NULL;
DO $$
DECLARE topic text;
BEGIN
 topic:=public.get_student_realtime_channel(current_setting('pp_stage.sid')::uuid,current_setting('pp_stage.tok')::uuid);
 IF topic NOT LIKE 'classroom-student:%' OR public.can_receive_student_realtime(topic) IS DISTINCT FROM true
 OR public.can_receive_student_realtime('classroom-student:'||gen_random_uuid()::text) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Student channel capability check failed'; END IF;
 BEGIN
  PERFORM public.get_student_realtime_channel(current_setting('pp_stage.sid')::uuid,gen_random_uuid());
  RAISE EXCEPTION 'Invalid student token accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 PERFORM set_config('pp_stage.topic',topic,true);
END $$;
RESET ROLE;
UPDATE public.live_sessions SET status='completed' WHERE id=current_setting('pp_stage.sid')::uuid;
SET LOCAL ROLE anon;
DO $$
BEGIN
 IF public.can_receive_student_realtime(current_setting('pp_stage.topic')) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Closed session channel still authorized'; END IF;
END $$;
RESET ROLE;
ROLLBACK TO SAVEPOINT stage_test;
RELEASE SAVEPOINT stage_test;
COMMIT;
'@
# Do not display intermediate claim values or channel tokens.
$result=@($sql | & docker exec -i -u postgres $db psql -d postgres -U supabase_admin -XqAt -v ON_ERROR_STOP=1)
if($LASTEXITCODE -ne 0){throw 'Private Realtime SQL test failed; transaction not committed. UI stays disabled.'}
$verify=SqlRead @'
SELECT jsonb_build_object(
 'receive_policies',(SELECT count(*) FROM pg_policies WHERE schemaname='realtime' AND tablename='messages' AND cmd='SELECT'),
 'direct_send_policies',(SELECT count(*) FROM pg_policies WHERE schemaname='realtime' AND tablename='messages' AND cmd<>'SELECT'),
 'test_lesson_rolled_back',NOT EXISTS(SELECT 1 FROM public.lessons WHERE id=-30101),
 'anon_teacher_rpc',has_function_privilege('anon','public.send_teacher_realtime_event(uuid,jsonb)','EXECUTE')
);
'@
$check=$verify | ConvertFrom-Json
if($check.receive_policies -ne 2 -or $check.direct_send_policies -ne 0 -or $check.test_lesson_rolled_back -ne $true -or $check.anon_teacher_rpc -ne $false){throw 'Final private Realtime verification failed.'}
Write-Output ($check | ConvertTo-Json)
Write-Output 'PASS: private Realtime SQL policy and capability checks; owner allowed, peer denied, invalid student token rejected, closed session denied.'
Write-Output 'PASS: temporary test lesson rolled back.'
Write-Output 'Actual WebSocket delivery, public-channel restrictions, student media signer and gateway tests remain pending.'
