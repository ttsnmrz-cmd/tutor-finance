# Create and verify separate synthetic platform admin on isolated staging only (#301).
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
 'unexpected_users',(SELECT count(*) FROM auth.users WHERE email IS NULL OR email NOT IN ('teacher-a@example.invalid','teacher-b@example.invalid','admin@example.invalid')));
ROLLBACK;
'@
$g=$gate | ConvertFrom-Json
if($g.cron -cne 'off' -or $g.pg_net -ne $false -or $g.tables -ne 49 -or $g.unexpected_users -ne 0){throw 'Database gate failed; no users created.'}
function New-Hex([int]$length){
  $bytes=New-Object byte[] $length
  $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
  try{$rng.GetBytes($bytes)}finally{$rng.Dispose()}
  return ([BitConverter]::ToString($bytes)).Replace('-','').ToLowerInvariant()
}
function B64Url([byte[]]$bytes){return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')}
function New-LocalJwt([string]$role){
  $now=[long]([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
  $h=B64Url ([Text.Encoding]::UTF8.GetBytes('{"alg":"HS256","typ":"JWT"}'))
  $p=B64Url ([Text.Encoding]::UTF8.GetBytes((@{role=$role;iss='supabase';iat=$now;exp=($now+900)} | ConvertTo-Json -Compress)))
  $mac=New-Object System.Security.Cryptography.HMACSHA256
  try{$mac.Key=[Text.Encoding]::UTF8.GetBytes($key);$sig=B64Url ($mac.ComputeHash([Text.Encoding]::UTF8.GetBytes("$h.$p")))}finally{$mac.Dispose()}
  return "$h.$p.$sig"
}
function Call-Auth([string]$path,[string]$jwt,$body){
  if($path -cnotin @('/admin/users','/token?grant_type=password')){throw 'Unexpected local Auth route.'}
  $json=$body | ConvertTo-Json -Compress -Depth 8
  $escaped=$json.Replace('\','\\').Replace('"','\"')
  # curl reads credentials from standard input; never put passwords/tokens in CLI arguments.
  $cfg=@(
    ('url = "http://auth:9999'+$path+'"'),
    'request = "POST"',
    'header = "Content-Type: application/json"',
    ('header = "Authorization: Bearer '+$jwt+'"'),
    ('header = "apikey: '+$jwt+'"'),
    ('data = "'+$escaped+'"')
  ) -join [Environment]::NewLine
  $raw=@($cfg | & docker exec -i $db curl -sS --noproxy '*' --max-time 10 --config - --write-out '\n%{http_code}')
  if($LASTEXITCODE -ne 0 -or $raw.Count -lt 2){throw 'Internal Auth request failed.'}
  $status=[int]$raw[-1]
  $data=($raw[0..($raw.Count-2)] -join [Environment]::NewLine) | ConvertFrom-Json
  return [pscustomobject]@{status=$status;data=$data}
}

$c=Inspect @('inspect','--type','container',$rest)
Assert-LocalContainer $c 'rest' 'public.ecr.aws/supabase/postgrest:v16.6'
if(-not $c.State.Running -or ($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0) -or $c.Config.Env -cnotcontains "PGRST_JWT_SECRET=$key"){throw 'REST safety check failed.'}
Remove-Variable c
$check=SqlRead @'
BEGIN READ ONLY;
SELECT jsonb_build_object(
 'teachers',(SELECT count(*) FROM auth.users WHERE email IN ('teacher-a@example.invalid','teacher-b@example.invalid')),
 'students',(SELECT count(*) FROM public.students),
 'unexpected_admins',(SELECT count(*) FROM public.platform_admins p LEFT JOIN auth.users u ON u.id=p.user_id WHERE u.email IS DISTINCT FROM 'admin@example.invalid'),
 'directory',to_regprocedure('public.get_platform_admin_directory_v1()') IS NOT NULL,
 'health',to_regprocedure('public.get_platform_system_health()') IS NOT NULL);
ROLLBACK;
'@
$g=$check | ConvertFrom-Json
if($g.teachers -ne 2 -or $g.students -ne 2 -or $g.unexpected_admins -ne 0 -or -not($g.directory -and $g.health)){throw 'Unexpected synthetic baseline.'}
$teacherFile=Join-Path $root 'synthetic-teachers.json'
$teachers=@((ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($teacherFile))))
if($teachers.Count -ne 2 -or $teachers[0].email -cne 'teacher-a@example.invalid' -or $teachers[1].email -cne 'teacher-b@example.invalid' -or @($teachers | Where-Object {$_.password -cnotmatch '^Stage-[AB][ab][12]-[0-9a-f]{32}$'}).Count){throw 'Unexpected teacher credentials file.'}
$adminFile=Join-Path $root 'synthetic-admin.json'
$adminId=SqlRead "SELECT id FROM auth.users WHERE email='admin@example.invalid';"
if(-not(Test-Path -LiteralPath $adminFile)){
 if($adminId){throw 'Admin already exists without saved credentials. No reset.'}
 $newAccount=@{email='admin@example.invalid';password=('Stage-Admin1-'+(New-Hex 16))}
 [IO.File]::WriteAllText($adminFile,($newAccount | ConvertTo-Json -Compress),[Text.Encoding]::ASCII)
 Remove-Variable newAccount
}
$admin=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($adminFile))
if($admin.email -cne 'admin@example.invalid' -or $admin.password -cnotmatch '^Stage-Admin1-[0-9a-f]{32}$'){throw 'Unexpected local admin credentials file.'}
$anon=New-LocalJwt 'anon'
$service=New-LocalJwt 'service_role'
if(-not $adminId){
 $created=Call-Auth '/admin/users' $service @{email=$admin.email;password=$admin.password;email_confirm=$true;user_metadata=@{full_name='Staging Administrator'}}
 if($created.status -notin @(200,201)){throw "Synthetic admin creation failed (HTTP $($created.status))."}
 $adminId=SqlRead "SELECT id FROM auth.users WHERE email='admin@example.invalid';"
 Remove-Variable created
}
if($adminId -cnotmatch '^[0-9a-f-]{36}$'){throw 'Admin identity unavailable.'}
$login=Call-Auth '/token?grant_type=password' $anon @{email=$admin.email;password=$admin.password}
if($login.status -ne 200 -or $login.data.user.id -cne $adminId -or $login.data.user.role -cne 'authenticated' -or -not $login.data.access_token){throw 'Admin login failed.'}
$adminToken=$login.data.access_token
Remove-Variable login
# Role assignment is limited to this exact verified synthetic account.
$sql=@'
BEGIN;
DO $$
BEGIN
 IF current_setting('cron.launch_active_jobs',true) IS DISTINCT FROM 'off'
 OR EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net')
 OR (SELECT count(*) FROM auth.users)<>3
 OR (SELECT count(*) FROM auth.users WHERE email IN ('teacher-a@example.invalid','teacher-b@example.invalid','admin@example.invalid'))<>3
 OR EXISTS(SELECT 1 FROM public.platform_admins p LEFT JOIN auth.users u ON u.id=p.user_id WHERE u.email IS DISTINCT FROM 'admin@example.invalid')
 THEN RAISE EXCEPTION 'Unexpected local admin state'; END IF;
END $$;
INSERT INTO public.platform_admins(user_id) SELECT id FROM auth.users WHERE email='admin@example.invalid'
ON CONFLICT(user_id) DO NOTHING;
COMMIT;
'@
$sql | & docker exec -i -u postgres $db psql -d postgres -U supabase_admin -Xq -v ON_ERROR_STOP=1
if($LASTEXITCODE -ne 0){throw 'Local admin role assignment failed.'}
function Call-AdminRpc([string]$name,[string]$jwt){
 if($name -cnotin @('get_platform_admin_directory_v1','get_platform_system_health','get_platform_admin_dashboard_v2')){throw 'Unexpected RPC.'}
 $cfg=@(
 ('url = "http://rest:3000/rpc/'+$name+'"'),
 'request = "POST"',
 'header = "Content-Type: application/json"',
 ('header = "Authorization: Bearer '+$jwt+'"'),
 'data = "{}"'
 ) -join [Environment]::NewLine
 $raw=@($cfg | & docker exec -i $db curl -sS --noproxy '*' --max-time 10 --config - --write-out '\n%{http_code}')
 if($LASTEXITCODE -ne 0 -or $raw.Count -lt 2){throw 'Internal admin RPC request failed.'}
 $status=[int]$raw[-1]
 $data=ConvertFrom-Json -InputObject ($raw[0..($raw.Count-2)] -join [Environment]::NewLine)
 return [pscustomobject]@{status=$status;data=$data}
}
$directory=Call-AdminRpc 'get_platform_admin_directory_v1' $adminToken
if($directory.status -ne 200 -or @($directory.data.administrators).Count -ne 1 -or $directory.data.administrators[0].id -cne $adminId -or $directory.data.resources.active_students -ne 2){throw "Admin directory verification failed (HTTP $($directory.status))."}
$health=Call-AdminRpc 'get_platform_system_health' $adminToken
if($health.status -ne 200 -or $health.data.database_bytes -le 0 -or $null -eq $health.data.observations){throw "System Health verification failed (HTTP $($health.status))."}
$dashboard=Call-AdminRpc 'get_platform_admin_dashboard_v2' $adminToken
if($dashboard.status -ne 200 -or $dashboard.data.total_teachers -ne 2){throw "Admin dashboard verification failed (HTTP $($dashboard.status))."}
foreach($teacher in $teachers){
 $login=Call-Auth '/token?grant_type=password' $anon @{email=$teacher.email;password=$teacher.password}
 if($login.status -ne 200 -or $login.data.user.email -cne $teacher.email -or -not $login.data.access_token){throw 'Teacher login failed.'}
 foreach($rpc in @('get_platform_admin_directory_v1','get_platform_system_health','get_platform_admin_dashboard_v2')){
  $denied=Call-AdminRpc $rpc $login.data.access_token
  if($denied.status -notin @(401,403) -or $denied.data.code -cne '42501'){throw "Teacher admin RPC denial failed: $rpc (HTTP $($denied.status))."}
 }
 Remove-Variable login,denied
}
foreach($rpc in @('get_platform_admin_directory_v1','get_platform_system_health','get_platform_admin_dashboard_v2')){
 $denied=Call-AdminRpc $rpc $anon
 if($denied.status -notin @(401,403,404)){throw "Anonymous RPC denial failed: $rpc."}
}
Write-Output 'PASS: independent synthetic administrator login and platform role.'
Write-Output 'PASS: Admin Directory, System Health and admin dashboard; both teachers and anon denied.'
Write-Output 'Admin credentials saved in FullStaging\synthetic-admin.json. Do not share that file.'
Write-Output 'Gateway application routes remain disabled; no production changes.'
