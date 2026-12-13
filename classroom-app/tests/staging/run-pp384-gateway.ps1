param([switch]$BrowserOnly)
$ErrorActionPreference = 'Stop'
# Isolated synthetic Docker project only. Never uses production URLs/keys.
Write-Host 'PP384 preflight: checking isolated Docker containers and ports'
$db='pp-snapshot-acceptance-db-1'
$rest='pp-snapshot-acceptance-rest-1'
$auth='pp-snapshot-acceptance-auth-1'
foreach($name in @($db,$rest,$auth)){
 $raw = & docker inspect $name
 if($LASTEXITCODE -ne 0){throw "Cannot inspect staging container: $name"}
 $info = ($raw -join [Environment]::NewLine) | ConvertFrom-Json
 $project = @($info)[0].Config.Labels.'com.docker.compose.project'
 if($project -cne 'pp-snapshot-acceptance'){throw "Unexpected staging container: $name"}
}
$root=(Resolve-Path "$PSScriptRoot\..\..").Path
$null=& docker start $db $rest $auth
if($LASTEXITCODE -ne 0){throw 'Could not start existing staging services'}
if((& docker port $auth '9999/tcp') -notmatch '^127\.0\.0\.1:55491$'){throw 'Unexpected Auth port'}
if((& docker port $rest '3000/tcp') -notmatch '^127\.0\.0\.1:55492$'){throw 'Unexpected REST port'}
$ready=$false
for($i=0;$i -lt 30;$i++){
 try{$null=Invoke-RestMethod 'http://127.0.0.1:55491/health' -TimeoutSec 2;$ready=$true;break}catch{Start-Sleep -Seconds 1}
}
if(!$ready){throw 'Local Auth did not become ready'}
function Sql([string]$query){
 $out=$query | & docker exec -i -u postgres $db psql -d postgres -U supabase_admin -XqAt -v ON_ERROR_STOP=1
 if($LASTEXITCODE -ne 0){throw 'Staging SQL failed'}
 return $out
}
Write-Host 'PP384 preflight: Auth ready; checking SQL and capturing rollback definitions'
# Refuse to overwrite any existing #384 candidate installation.
$existing=Sql "SELECT to_regclass('public.pp384_answer_versions') IS NOT NULL OR to_regclass('public.pp384_enabled_scopes') IS NOT NULL OR to_regclass('public.pp384_rollout_teachers') IS NOT NULL OR to_regprocedure('public.pp384_send_transport(uuid,uuid,uuid,uuid,uuid,bigint,uuid,uuid,bigint,jsonb,uuid)') IS NOT NULL OR to_regprocedure('public.pp384_publish_presentation(uuid,uuid,uuid,uuid,uuid,bigint,uuid,text,text,text,jsonb)') IS NOT NULL;"
if(($existing -join '').Trim() -ne 'f'){throw 'Existing #384 staging candidate detected; do not overwrite it'}
$oldWriter=(Sql "SELECT pg_get_functiondef('public.save_snapshot_progress(uuid,uuid,uuid,bigint,jsonb,uuid)'::regprocedure);") -join "`n"
$oldReader=(Sql "SELECT pg_get_functiondef('public.get_snapshot_progress_with_status(uuid,uuid,uuid,uuid)'::regprocedure);") -join "`n"
if(!$oldWriter -or !$oldReader){throw 'Cannot capture rollback definitions'}
$teacher=$null;$seeded=$false;$migrationStarted=$false
$repoRoot=(Resolve-Path "$root\..").Path
$privateSql=Join-Path $repoRoot 'legacy\supabase\drafts\20261207_pp384_private_answer_operations.sql'
$gatedSql=Join-Path $repoRoot 'legacy\supabase\drafts\20261207_pp384_gated_answer_transport.sql'
$student=[guid]::NewGuid().ToString()
$session=[guid]::NewGuid().ToString()
$snapshot=[guid]::NewGuid().ToString()
$plan=[guid]::NewGuid().ToString()
$token=[guid]::NewGuid().ToString()
$lesson=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$material='{"title":"PP384 synthetic shared answers","blocks":[{"id":"gap","type":"gaps","choiceMode":"typed","content":"____ ____ ____","items":[{"expected":"a"},{"expected":"b"},{"expected":"c"}]},{"id":"match","type":"matching","items":[{"prompt":"a","expected":"a"},{"prompt":"b","expected":"b"}]}]}'
if($BrowserOnly){$material=Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $PSScriptRoot 'shared-answer-browser-plan.json')}
$material=$material.Replace("'","''")
try{
 Write-Host 'PP384 staging: installing private and gated SQL'
 $migrationStarted=$true
 $null=Sql (Get-Content -Raw -LiteralPath $privateSql)
 $null=Sql (Get-Content -Raw -LiteralPath $gatedSql)
 if($BrowserOnly){
  $null=Sql (Get-Content -Raw -LiteralPath (Join-Path $repoRoot 'legacy\supabase\drafts\20261207_pp384_rollout.sql'))
  $null=Sql (Get-Content -Raw -LiteralPath (Join-Path $repoRoot 'legacy\supabase\drafts\20261207_pp384_shared_presentation.sql'))
 }
 # Only the isolated synthetic gateway gets EXECUTE. No production grants.
 $null=Sql @'
BEGIN;
GRANT EXECUTE ON FUNCTION public.pp384_read_transport(uuid,uuid,uuid,uuid,uuid) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pp384_send_transport(uuid,uuid,uuid,uuid,uuid,bigint,uuid,uuid,bigint,jsonb,uuid) TO anon,authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
'@
 Write-Host 'PP384 staging: creating synthetic teacher, learner and lesson'
 $credentials=@{email=("pp384-"+[guid]::NewGuid().ToString()+"@example.test");password=("Test-only-"+[guid]::NewGuid().ToString())} | ConvertTo-Json -Compress
 $signup=Invoke-RestMethod 'http://127.0.0.1:55491/signup' -Method Post -ContentType 'application/json' -Body $credentials
 $teacher=[string]$signup.user.id
 if(!$teacher){$teacher=[string]$signup.id}
 if(!$teacher -or $teacher -notmatch '^[0-9a-f-]{36}$'){throw 'Synthetic signup did not return user id'}
 $login=Invoke-RestMethod 'http://127.0.0.1:55491/token?grant_type=password' -Method Post -ContentType 'application/json' -Body $credentials
 if(!$login.access_token -or $login.user.id -ne $teacher){throw 'Synthetic login failed'}
 if($BrowserOnly){$null=Sql "INSERT INTO public.pp384_rollout_teachers(teacher_id) VALUES ('$teacher');"}
 $null=Sql @"
BEGIN;
INSERT INTO public.students(id,teacher_id,archived) VALUES ('$student','$teacher',false);
INSERT INTO public.lessons(id,teacher_id,student_id,date,time,timezone,duration,status)
VALUES ($lesson,'$teacher','$student',current_date,'12:00','UTC',60,'scheduled');
INSERT INTO public.teaching_lesson_plans(id,teacher_id,revision,body)
VALUES ('$plan','$teacher',1,'$material');
INSERT INTO public.live_sessions(id,calendar_lesson_id,teacher_id,status,material_plan_id,started_at,updated_at)
VALUES ('$session',$lesson,'$teacher','active','$plan',now(),now());
INSERT INTO public.live_session_participants(session_id,student_id) VALUES ('$session','$student');
INSERT INTO public.student_portal_access(student_id,teacher_id,access_token) VALUES ('$student','$teacher','$token');
INSERT INTO public.live_material_snapshots(id,session_id,teacher_id,source_plan_id,source_revision,body)
VALUES ('$snapshot','$session','$teacher','$plan',1,'$material');
UPDATE public.live_sessions SET material_snapshot_id='$snapshot' WHERE id='$session';
COMMIT;
"@
 $seeded=$true
 if($BrowserOnly){
  $activated=Sql "SELECT EXISTS(SELECT 1 FROM public.pp384_enabled_scopes WHERE session_id='$session' AND snapshot_id='$snapshot' AND student_id='$student');"
  if(($activated -join '').Trim() -ne 't'){throw 'New pilot session did not activate automatically'}
  Write-Host 'PASS new pilot lesson automatically enrolled'
  $null=Sql "NOTIFY pgrst, 'reload schema';"
 }else{$null=Sql "SELECT public.pp384_enable_scope('$session','$snapshot','$student'); NOTIFY pgrst, 'reload schema';"}
 $env:PP384_FIXTURE=@{teacherKey=$login.access_token;session=$session;snapshot=$snapshot;student=$student;token=$token} | ConvertTo-Json -Compress
 if($BrowserOnly){
  Write-Host 'PP384 staging: starting Chromium with real local PostgREST'
  & docker run --rm --pull never --network pp-snapshot-acceptance_default --env PP384_FIXTURE --mount "type=bind,source=$root,target=/pp384,readonly" profiprofit-qa-284:latest sh -ec 'mkdir -p /tmp/pp384-browser; cp -R /pp384/src /pp384/tests /pp384/package.json /pp384/vite.config.ts /pp384/tsconfig.json /tmp/pp384-browser/; test -d /qa/classroom-app/node_modules; ln -s /qa/classroom-app/node_modules /tmp/pp384-browser/node_modules; cd /tmp/pp384-browser; node tests/staging/run-pp384-browser.mjs'
  if($LASTEXITCODE -ne 0){throw 'PP384 staging browser acceptance failed'}
 }else{
  Write-Host 'Running exact candidate transport against real local PostgREST...'
  & docker run --rm --pull never --network pp-snapshot-acceptance_default --env PP384_FIXTURE --mount "type=bind,source=$root,target=/pp384,readonly" profiprofit-qa-284:latest node --experimental-strip-types /pp384/tests/staging/shared-answer-gateway.mjs
  if($LASTEXITCODE -ne 0){throw 'PP384 staging API acceptance failed'}
 }
}finally{
 Write-Host 'PP384 staging: cleaning synthetic fixture and restoring SQL'
 Remove-Item Env:PP384_FIXTURE -ErrorAction SilentlyContinue
 try{
 if($seeded){
  $null=Sql @"
BEGIN;
UPDATE public.live_sessions SET material_snapshot_id=NULL WHERE id='$session';
DELETE FROM public.live_snapshot_finish_ack WHERE session_id='$session' AND student_id='$student';
DELETE FROM public.live_snapshot_progress WHERE session_id='$session' AND student_id='$student';
DELETE FROM public.live_material_snapshots WHERE id='$snapshot' AND session_id='$session';
DELETE FROM public.live_session_participants WHERE session_id='$session' AND student_id='$student';
DELETE FROM public.live_sessions WHERE id='$session' AND calendar_lesson_id=$lesson;
DELETE FROM public.student_portal_access WHERE student_id='$student' AND teacher_id='$teacher';
DELETE FROM public.lessons WHERE id=$lesson AND teacher_id='$teacher';
DELETE FROM public.teaching_lesson_plans WHERE id='$plan' AND teacher_id='$teacher';
DELETE FROM public.students WHERE id='$student' AND teacher_id='$teacher';
COMMIT;
"@
 }
 if($teacher -and $teacher -match '^[0-9a-f-]{36}$'){$null=Sql "DELETE FROM auth.users WHERE id='$teacher';"}
 }finally{
 if($migrationStarted){
  # Restore the actual installed legacy definitions and then remove only
  # candidate-owned objects. Do not cascade into any existing schema.
  $restore="BEGIN;`n"+$oldWriter+";`n"+$oldReader+";`n"
  $restore+=@'
DROP TRIGGER IF EXISTS pp384_rollout_session ON public.live_sessions;
DROP TRIGGER IF EXISTS pp384_rollout_participant_lock ON public.live_session_participants;
DROP TRIGGER IF EXISTS pp384_rollout_participant ON public.live_session_participants;
DROP FUNCTION IF EXISTS public.pp384_rollout_session_trigger();
DROP FUNCTION IF EXISTS public.pp384_rollout_participant_lock();
DROP FUNCTION IF EXISTS public.pp384_rollout_participant_trigger();
DROP TABLE IF EXISTS public.pp384_rollout_sessions;
DROP TABLE IF EXISTS public.pp384_rollout_teachers;
DROP FUNCTION IF EXISTS public.pp384_publish_presentation(uuid,uuid,uuid,uuid,uuid,bigint,uuid,text,text,text,jsonb);
DROP FUNCTION IF EXISTS public.pp384_send_transport(uuid,uuid,uuid,uuid,uuid,bigint,uuid,uuid,bigint,jsonb,uuid);
DROP FUNCTION IF EXISTS public.pp384_read_transport(uuid,uuid,uuid,uuid,uuid);
DROP FUNCTION IF EXISTS public.pp384_enable_scope(uuid,uuid,uuid);
DROP FUNCTION IF EXISTS public.pp384_require_platform_access();
DROP FUNCTION IF EXISTS public.pp384_validate_intent(jsonb,jsonb);
DROP FUNCTION IF EXISTS public.pp384_valid_index(jsonb,integer);
DROP FUNCTION IF EXISTS public.pp384_apply_answer_op_internal(uuid,uuid,uuid,uuid,uuid,jsonb,boolean);
DROP FUNCTION IF EXISTS public.pp384_effective_material(uuid,jsonb);
DROP FUNCTION IF EXISTS public.pp384_reduce_answer_op(jsonb,jsonb,bigint,bigint,jsonb,boolean);
DROP TABLE IF EXISTS public.pp384_live_permits;
DROP TABLE IF EXISTS public.pp384_writer_chain;
DROP TABLE IF EXISTS public.pp384_enabled_scopes;
DROP TABLE IF EXISTS public.pp384_answer_receipts;
DROP TABLE IF EXISTS public.pp384_answer_versions;
NOTIFY pgrst, 'reload schema';
COMMIT;
'@
  $null=Sql $restore
  $restored=Sql "SELECT to_regclass('public.pp384_answer_versions') IS NULL AND to_regclass('public.pp384_enabled_scopes') IS NULL AND to_regclass('public.pp384_rollout_teachers') IS NULL AND to_regprocedure('public.pp384_publish_presentation(uuid,uuid,uuid,uuid,uuid,bigint,uuid,text,text,text,jsonb)') IS NULL;"
  if(($restored -join '').Trim() -ne 't'){throw 'Candidate rollback verification failed'}
  Write-Host 'PASS isolated candidate SQL rollback'
 }
 }
 Write-Host 'PP384 synthetic fixture cleaned (existing staging services left running)'
}
