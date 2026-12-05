# Start isolated PostgREST and test real tenant permissions (#301).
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
foreach($peer in $n.Containers.PSObject.Properties.Value){if($peer.Name -cnotin @($db,$auth,$rest)){throw 'Unexpected staging network peer.'}}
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

if([int](SqlRead 'SELECT count(*) FROM auth.users;') -ne 2){throw 'Expected two synthetic Auth users.'}
$rls=SqlRead @'
SELECT count(*)=4 AND bool_and(relrowsecurity) FROM pg_class
WHERE relnamespace='public'::regnamespace AND relname IN ('students','lessons','payments','teaching_lesson_plans');
'@
if($rls -cne 't'){throw 'Core RLS safety gate failed.'}
$priv=SqlRead "SELECT has_table_privilege('anon','public.students','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER');"
if($priv -cne 'f'){throw 'Direct anonymous students access is not disabled.'}
$names=@(& docker ps -a --format '{{.Names}}')
if($LASTEXITCODE -ne 0){throw 'Cannot list containers.'}
function Assert-Rest($c){
  Assert-LocalContainer $c 'rest' 'public.ecr.aws/supabase/postgrest:v16.6'
  if($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0){throw 'REST must not publish host ports.'}
  if($c.Config.Env -cnotcontains "PGRST_JWT_SECRET=$key" -or -not (@($c.Config.Env | Where-Object {$_ -cmatch '^PGRST_DB_URI=postgres://authenticator:[0-9a-f]{64}@db:5432/postgres$'}).Count -eq 1)){throw 'Unexpected REST configuration.'}
}
$restOverlay=Join-Path $root 'compose.rest.yml'
$yaml=@'
services:
  rest:
    image: public.ecr.aws/supabase/postgrest:v16.6
    networks: [private]
    environment:
      PGRST_DB_URI: postgres://authenticator:__DB__@db:5432/postgres
      PGRST_DB_SCHEMAS: public
      PGRST_DB_ANON_ROLE: anon
      PGRST_JWT_SECRET: __JWT__
'@
$yaml=$yaml.Replace('__DB__','${PP_STAGE_DB_PASSWORD:?}').Replace('__JWT__','${PP_STAGE_JWT_SECRET:?}')
if($names -ccontains $rest){
  $c=Inspect @('inspect','--type','container',$rest)
  Assert-Rest $c
  Remove-Variable c
  if(-not(Test-Path -LiteralPath $restOverlay)){throw 'Existing REST container without original configuration.'}
}
if(Test-Path -LiteralPath $restOverlay){
  if([IO.File]::ReadAllText($restOverlay) -cne $yaml){throw 'Existing REST configuration differs. No overwrite.'}
}else{[IO.File]::WriteAllText($restOverlay,$yaml,[Text.Encoding]::ASCII)}
$compose=@('compose','--project-name',$project,'--env-file',$envPath,'--env-file',$authEnv,'-f',$base,'-f',$overlay,'-f',$restOverlay)
$configRaw=& docker @compose config --format json
if($LASTEXITCODE -ne 0){throw 'Compose configuration invalid.'}
$config=($configRaw -join [Environment]::NewLine) | ConvertFrom-Json
$a=$config.services.rest
if(@($config.services.PSObject.Properties.Name).Count -ne 3 -or $a.image -cne 'public.ecr.aws/supabase/postgrest:v16.6' -or @($a.networks.PSObject.Properties.Name).Count -ne 1 -or $a.networks.PSObject.Properties.Name -cnotcontains 'private' -or ($null -ne $a.ports -and @($a.ports).Count -gt 0) -or $config.networks.private.internal -ne $true -or $config.networks.private.name -cne $network -or $a.environment.PGRST_DB_URI -cnotmatch '^postgres://authenticator:[0-9a-f]{64}@db:5432/postgres$' -or $a.environment.PGRST_JWT_SECRET -cne $key -or $a.environment.PGRST_DB_ANON_ROLE -cne 'anon' -or $a.environment.PGRST_DB_SCHEMAS -cne 'public'){throw 'Rendered REST configuration failed safety check.'}
Remove-Variable configRaw,config,a
$role=@'
\getenv password POSTGRES_PASSWORD
ALTER ROLE authenticator PASSWORD :'password';
'@
$role | & docker exec -i -u postgres $db psql -d postgres -U supabase_admin -Xq -v ON_ERROR_STOP=1
if($LASTEXITCODE -ne 0){throw 'Local REST database role setup failed.'}
& docker @compose up -d --no-deps --pull never rest
if($LASTEXITCODE -ne 0){throw 'Local REST start failed. No reset.'}
$c=Inspect @('inspect','--type','container',$rest)
Assert-Rest $c
if(-not $c.State.Running){throw 'REST container not running.'}
Remove-Variable c
$healthy=$false
for($i=0;$i -lt 20;$i++){
  $healthRaw=& docker exec $db curl -fs --noproxy '*' --max-time 3 http://rest:3000/
  if($LASTEXITCODE -eq 0){$healthy=$true;break}
  Start-Sleep -Seconds 1
}
if(-not $healthy){throw 'REST health check failed. UI remains disabled.'}
Write-Output 'PASS: internal PostgREST; no host ports.'
$credentialsPath=Join-Path $root 'synthetic-teachers.json'
if(-not(Test-Path -LiteralPath $credentialsPath)){throw 'Synthetic teacher credentials missing.'}
$accounts=@((ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($credentialsPath))))
if($accounts.Count -ne 2 -or $accounts[0].email -cne 'teacher-a@example.invalid' -or $accounts[1].email -cne 'teacher-b@example.invalid' -or @($accounts | Where-Object {$_.password -cnotmatch '^Stage-[AB][ab][12]-[0-9a-f]{32}$'}).Count){throw 'Unexpected local credentials file.'}
$anon=New-LocalJwt 'anon'
$tokens=@()
$teachers=@()
foreach($account in $accounts){
  $login=Call-Auth '/token?grant_type=password' $anon @{email=$account.email;password=$account.password}
  if($login.status -ne 200 -or $login.data.user.role -cne 'authenticated' -or $login.data.user.email -cne $account.email -or $login.data.user.id -cnotmatch '^[0-9a-f-]{36}$' -or -not $login.data.access_token){throw 'Synthetic teacher login failed.'}
  $teachers+=$login.data.user.id
  $tokens+=$login.data.access_token
}
if($teachers[0] -eq $teachers[1]){throw 'Teacher identity collision.'}
function Call-Rest([string]$method,[string]$path,[string]$jwt,$body=$null){
  if($method -cnotin @('GET','POST') -or $path -cnotmatch '^/students(\?id=eq\.[0-9a-f-]{36}&select=id,teacher_id,name|\?select=id,teacher_id,name)?$'){throw 'Unexpected local REST route.'}
  $cfg=@(
    ('url = "http://rest:3000'+$path+'"'),
    ('request = "'+$method+'"'),
    'header = "Content-Type: application/json"',
    ('header = "Authorization: Bearer '+$jwt+'"'),
    'header = "Prefer: return=representation"'
  )
  if($null -ne $body){
    $json=$body | ConvertTo-Json -Compress -Depth 8
    $cfg+=('data = "'+$json.Replace('\','\\').Replace('"','\"')+'"')
  }
  $raw=@(($cfg -join [Environment]::NewLine) | & docker exec -i $db curl -sS --noproxy '*' --max-time 10 --config - --write-out '\n%{http_code}')
  if($LASTEXITCODE -ne 0 -or $raw.Count -lt 2){throw 'Internal REST request failed.'}
  $status=[int]$raw[-1]
  $data=ConvertFrom-Json -InputObject ($raw[0..($raw.Count-2)] -join [Environment]::NewLine)
  return [pscustomobject]@{status=$status;data=$data}
}
$ids=@('30100000-0000-4000-8000-000000000001','30100000-0000-4000-8000-000000000002')
$studentNames=@('Stage Student A','Stage Student B')
for($i=0;$i -lt 2;$i++){
  $path='/students?id=eq.'+$ids[$i]+'&select=id,teacher_id,name'
  $row=Call-Rest 'GET' $path $tokens[$i]
  if($row.status -ne 200){throw "Own-student read failed (HTTP $($row.status))."}
  if(@($row.data).Count -eq 0){
    $seed=Call-Rest 'POST' '/students' $tokens[$i] @{id=$ids[$i];teacher_id=$teachers[$i];name=$studentNames[$i];timezone='UTC';telegram_notify_1h=$false;telegram_notify_10m=$false;telegram_notify_changes=$false;telegram_notify_payments=$false;telegram_notify_balance=$false}
    if($seed.status -ne 201){throw "Synthetic student creation failed (HTTP $($seed.status))."}
    $row=Call-Rest 'GET' $path $tokens[$i]
  }
  if($row.status -ne 200 -or @($row.data).Count -ne 1 -or $row.data[0].teacher_id -cne $teachers[$i] -or $row.data[0].name -cne $studentNames[$i]){throw 'Unexpected own student result; no overwrite performed.'}
}
for($i=0;$i -lt 2;$i++){
  $peer=1-$i
  $path='/students?id=eq.'+$ids[$peer]+'&select=id,teacher_id,name'
  $other=Call-Rest 'GET' $path $tokens[$i]
  if($other.status -ne 200 -or @($other.data).Count -ne 0){throw 'Cross-tenant read was not denied.'}
  $list=Call-Rest 'GET' '/students?select=id,teacher_id,name' $tokens[$i]
  if($list.status -ne 200 -or @($list.data).Count -ne 1 -or $list.data[0].id -cne $ids[$i]){throw 'Tenant list isolation failed.'}
}
$denied=Call-Rest 'GET' '/students?select=id,teacher_id,name' $anon
if($denied.status -notin @(401,403)){throw "Direct anon table access not denied (HTTP $($denied.status))."}
$forged=Call-Rest 'POST' '/students' $tokens[0] @{id='30100000-0000-4000-8000-000000000003';teacher_id=$teachers[1];name='Forbidden staging test';timezone='UTC'}
if($forged.status -notin @(401,403) -or $forged.data.code -cne '42501'){throw "Cross-tenant insert did not return expected RLS denial (HTTP $($forged.status)). Stop before UI."}
Write-Output 'PASS: two synthetic students; both teachers see only their own rows.'
Write-Output 'PASS: direct anonymous table read and cross-tenant insert denied.'
Write-Output 'Storage, Realtime, admin permissions and UI remain pending.'
