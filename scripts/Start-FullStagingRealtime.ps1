# Start isolated Realtime service; do not expose WebSocket gateway yet (#301).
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
foreach($spec in @(@{name=$rest;service='rest';image='public.ecr.aws/supabase/postgrest:v16.6'},@{name=$storage;service='storage';image='public.ecr.aws/supabase/storage-api:v1.98.8'})){
  $c=Inspect @('inspect','--type','container',$spec.name)
  Assert-LocalContainer $c $spec.service $spec.image
  if(-not $c.State.Running -or ($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0)){throw 'Existing service isolation failed.'}
  Remove-Variable c
}
$restOverlay=Join-Path $root 'compose.rest.yml'
$storageOverlay=Join-Path $root 'compose.storage.yml'
$storageEnv=Join-Path $root 'storage.env'
$rtOverlay=Join-Path $root 'compose.realtime.yml'
$rtEnv=Join-Path $root 'realtime.env'
$names=@(& docker ps -a --format '{{.Names}}')
if($LASTEXITCODE -ne 0){throw 'Cannot list containers.'}
function Assert-Realtime($c){
  Assert-LocalContainer $c 'realtime' 'supabase/realtime:v2.177.1'
  if(($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0) -or $c.Config.Env -cnotcontains "API_JWT_SECRET=$key" -or $c.Config.Env -cnotcontains 'DB_HOST=db' -or $c.Config.Env -cnotcontains 'DB_USER=supabase_admin' -or $c.Config.Env -cnotcontains 'SELF_HOST_TENANT_NAME=realtime'){throw 'Unexpected Realtime configuration.'}
}
if($names -ccontains $realtime){
  $c=Inspect @('inspect','--type','container',$realtime)
  Assert-Realtime $c
  Remove-Variable c
  if(-not(Test-Path -LiteralPath $rtEnv) -or -not(Test-Path -LiteralPath $rtOverlay)){throw 'Existing Realtime without original configuration. No reset.'}
}
if(-not(Test-Path -LiteralPath $rtEnv)){
  $enc=New-Hex 8
  [IO.File]::WriteAllText($rtEnv,("PP_STAGE_REALTIME_KEY=$enc"+[Environment]::NewLine),[Text.Encoding]::ASCII)
  Remove-Variable enc
}
if([IO.File]::ReadAllText($rtEnv).Trim() -cnotmatch '^PP_STAGE_REALTIME_KEY=[0-9a-f]{16}$'){throw 'Unexpected Realtime environment file.'}
$yaml=@'
services:
  realtime:
    image: supabase/realtime:v2.177.1
    networks: [private]
    environment:
      PORT: 4000
      DB_HOST: db
      DB_PORT: 5432
      DB_USER: supabase_admin
      DB_PASSWORD: __DB__
      DB_NAME: postgres
      DB_AFTER_CONNECT_QUERY: SET search_path TO _realtime
      DB_ENC_KEY: __ENC__
      API_JWT_SECRET: __JWT__
      METRICS_JWT_SECRET: __JWT__
      SECRET_KEY_BASE: __JWT__
      APP_NAME: realtime
      SEED_SELF_HOST: 'true'
      SELF_HOST_TENANT_NAME: realtime
'@
$yaml=$yaml.Replace('__DB__','${PP_STAGE_DB_PASSWORD:?}').Replace('__JWT__','${PP_STAGE_JWT_SECRET:?}').Replace('__ENC__','${PP_STAGE_REALTIME_KEY:?}')
if(Test-Path -LiteralPath $rtOverlay){
  if([IO.File]::ReadAllText($rtOverlay) -cne $yaml){throw 'Existing Realtime compose differs. No overwrite.'}
}else{[IO.File]::WriteAllText($rtOverlay,$yaml,[Text.Encoding]::ASCII)}
$compose=@('compose','--project-name',$project,'--env-file',$envPath,'--env-file',$authEnv,'--env-file',$storageEnv,'--env-file',$rtEnv,'-f',$base,'-f',$overlay,'-f',$restOverlay,'-f',$storageOverlay,'-f',$rtOverlay)
$configRaw=& docker @compose config --format json
if($LASTEXITCODE -ne 0){throw 'Compose configuration invalid.'}
$config=($configRaw -join [Environment]::NewLine) | ConvertFrom-Json
$a=$config.services.realtime
if(@($config.services.PSObject.Properties.Name).Count -ne 5 -or $a.image -cne 'supabase/realtime:v2.177.1' -or @($a.networks.PSObject.Properties.Name).Count -ne 1 -or $a.networks.PSObject.Properties.Name -cnotcontains 'private' -or ($null -ne $a.ports -and @($a.ports).Count -gt 0) -or $config.networks.private.internal -ne $true -or $config.networks.private.name -cne $network -or $a.environment.DB_HOST -cne 'db' -or $a.environment.DB_USER -cne 'supabase_admin' -or $a.environment.API_JWT_SECRET -cne $key -or $a.environment.DB_PASSWORD -cnotmatch '^[0-9a-f]{64}$' -or $a.environment.SELF_HOST_TENANT_NAME -cne 'realtime'){throw 'Rendered Realtime configuration failed safety check.'}
Remove-Variable configRaw,config,a
$role=@'
\getenv password POSTGRES_PASSWORD
ALTER ROLE supabase_admin PASSWORD :'password';
CREATE SCHEMA IF NOT EXISTS _realtime AUTHORIZATION supabase_admin;
'@
$role | & docker exec -i -u postgres $db psql -d postgres -U supabase_admin -Xq -v ON_ERROR_STOP=1
if($LASTEXITCODE -ne 0){throw 'Local Realtime database role setup failed.'}
& docker @compose up -d --no-deps --pull never realtime
if($LASTEXITCODE -ne 0){throw 'Local Realtime start failed. No reset.'}
$c=Inspect @('inspect','--type','container',$realtime)
Assert-Realtime $c
if(-not $c.State.Running){throw 'Realtime not running.'}
Remove-Variable c
$anon=New-LocalJwt 'anon'
$cfg=@(
  'url = "http://realtime:4000/api/tenants/realtime/health"',
  ('header = "Authorization: Bearer '+$anon+'"')
) -join [Environment]::NewLine
$healthy=$false
$lastStatus=''
for($i=0;$i -lt 40;$i++){
  $raw=@($cfg | & docker exec -i $db curl -s --noproxy '*' --max-time 3 --config - --write-out '\n%{http_code}')
  if($LASTEXITCODE -eq 0 -and $raw.Count -gt 0){
    $lastStatus=$raw[-1]
    if($lastStatus -eq '200'){
      try{
        $health=ConvertFrom-Json -InputObject ($raw[0..($raw.Count-2)] -join [Environment]::NewLine)
        if($health.healthy -eq $true -or $health.data.healthy -eq $true){$healthy=$true;break}
      }catch{}
    }
  }
  Start-Sleep -Seconds 1
}
if(-not $healthy){throw "Internal Realtime tenant health not confirmed (HTTP $lastStatus). Do not start gateway or UI."}
$state=SqlRead @'
BEGIN READ ONLY;
SELECT jsonb_build_object(
 'cron',current_setting('cron.launch_active_jobs',true),
 'pg_net',EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net'),
 'tenant_table',to_regclass('_realtime.tenants') IS NOT NULL,
 'messages_table',to_regclass('realtime.messages') IS NOT NULL,
 'send_function',EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='realtime' AND p.proname='send'),
 'topic_function',to_regprocedure('realtime.topic()') IS NOT NULL,
 'messages_rls',COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass('realtime.messages')),false)
);
ROLLBACK;
'@
$check=$state | ConvertFrom-Json
Write-Output ($check | ConvertTo-Json)
if($check.cron -cne 'off' -or $check.pg_net -ne $false -or -not($check.tenant_table -and $check.messages_table -and $check.send_function -and $check.topic_function -and $check.messages_rls)){throw 'Realtime schema safety gate failed.'}
Write-Output 'PASS: internal Realtime tenant health and schema; no published ports.'
Write-Output 'Private channel policies, WebSocket delivery/denial and gateway tests remain pending. UI remains disabled.'
