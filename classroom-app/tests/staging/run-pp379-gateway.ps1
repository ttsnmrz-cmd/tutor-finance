$ErrorActionPreference = 'Stop'
# Isolated synthetic Docker project only. Never uses production URLs/keys.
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
$teacher=$null;$seeded=$false
$student=[guid]::NewGuid().ToString()
$session=[guid]::NewGuid().ToString()
$snapshot=[guid]::NewGuid().ToString()
$plan=[guid]::NewGuid().ToString()
$token=[guid]::NewGuid().ToString()
$lesson=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
try{
 $credentials=@{email=("pp379-"+[guid]::NewGuid().ToString()+"@example.test");password=("Test-only-"+[guid]::NewGuid().ToString())} | ConvertTo-Json -Compress
 $signup=Invoke-RestMethod 'http://127.0.0.1:55491/signup' -Method Post -ContentType 'application/json' -Body $credentials
 $teacher=[string]$signup.user.id
 if(!$teacher){$teacher=[string]$signup.id}
 if(!$teacher -or $teacher -notmatch '^[0-9a-f-]{36}$'){throw 'Synthetic signup did not return user id'}
 $login=Invoke-RestMethod 'http://127.0.0.1:55491/token?grant_type=password' -Method Post -ContentType 'application/json' -Body $credentials
 if(!$login.access_token -or $login.user.id -ne $teacher){throw 'Synthetic login failed'}
 $null=Sql @"
BEGIN;
INSERT INTO public.students(id,teacher_id,archived) VALUES ('$student','$teacher',false);
INSERT INTO public.lessons(id,teacher_id,student_id,date,time,timezone,duration,status)
VALUES ($lesson,'$teacher','$student',current_date,'12:00','UTC',60,'scheduled');
INSERT INTO public.teaching_lesson_plans(id,teacher_id,revision,body)
VALUES ('$plan','$teacher',1,'{"title":"PP379 synthetic conflict","blocks":[]}');
INSERT INTO public.live_sessions(id,calendar_lesson_id,teacher_id,status,material_plan_id,started_at,updated_at)
VALUES ('$session',$lesson,'$teacher','active','$plan',now(),now());
INSERT INTO public.live_session_participants(session_id,student_id) VALUES ('$session','$student');
INSERT INTO public.student_portal_access(student_id,teacher_id,access_token) VALUES ('$student','$teacher','$token');
INSERT INTO public.live_material_snapshots(id,session_id,teacher_id,source_plan_id,source_revision,body)
VALUES ('$snapshot','$session','$teacher','$plan',1,'{"title":"PP379 synthetic conflict","blocks":[]}');
UPDATE public.live_sessions SET material_snapshot_id='$snapshot' WHERE id='$session';
COMMIT;
"@
 $seeded=$true
 $env:PP379_FIXTURE=@{teacherKey=$login.access_token;session=$session;snapshot=$snapshot;student=$student;token=$token} | ConvertTo-Json -Compress
 Write-Host 'Running exact candidate transport against real local PostgREST...'
 & docker run --rm --network pp-snapshot-acceptance_default --env PP379_FIXTURE --mount "type=bind,source=$root,target=/pp379,readonly" profiprofit-qa-284:latest node --experimental-strip-types /pp379/tests/staging/snapshot-conflict-gateway.mjs
 if($LASTEXITCODE -ne 0){throw 'PP379 staging API acceptance failed'}
}finally{
 Remove-Item Env:PP379_FIXTURE -ErrorAction SilentlyContinue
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
 Write-Host 'PP379 synthetic fixture cleaned (existing staging services left running)'
}
