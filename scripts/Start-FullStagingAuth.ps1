# Start only the local isolated GoTrue service for #301.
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
foreach($peer in $n.Containers.PSObject.Properties.Value){if($peer.Name -cnotin @($db,$auth)){throw 'Unexpected staging network peer.'}}
$c=Inspect @('inspect','--type','container',$db)
Assert-LocalContainer $c 'db' 'public.ecr.aws/supabase/postgres:17.12.0.002'
if(-not $c.State.Running -or $c.State.Health.Status -cne 'healthy' -or ($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0)){throw 'Database is not healthy or has a published port.'}
$m=@($c.Mounts | Where-Object {$_.Destination -eq '/var/lib/postgresql/data'})
if($m.Count -ne 1 -or $m[0].Type -cne 'volume' -or $m[0].Name -cne 'pp-full-staging-db-data'){throw 'Unexpected database volume.'}
Remove-Variable c
$names=@(& docker ps -a --format '{{.Names}}')
if($LASTEXITCODE -ne 0){throw 'Cannot list containers.'}
if($names -ccontains $auth){
  $c=Inspect @('inspect','--type','container',$auth)
  Assert-LocalContainer $c 'auth' 'public.ecr.aws/supabase/gotrue:v2.198.0'
  $binding=@($c.HostConfig.PortBindings.'9999/tcp')
  $hasPorts=($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0)
  if($hasPorts -and (@($c.HostConfig.PortBindings.PSObject.Properties).Count -ne 1 -or $binding.Count -ne 1 -or $binding[0].HostIp -cne '127.0.0.1' -or $binding[0].HostPort -cne '55591')){throw 'Unexpected Auth port binding.'}
  if(-not(Test-Path -LiteralPath $authEnv) -or -not(Test-Path -LiteralPath $overlay)){throw 'Existing Auth container without original configuration.'}
  Remove-Variable c
}
$gate=@'
BEGIN READ ONLY;
SELECT jsonb_build_object(
 'cron',current_setting('cron.launch_active_jobs',true),
 'pg_net',EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net'),
 'tables',(SELECT count(*) FROM pg_tables WHERE schemaname='public'),
 'auth_users',to_regclass('auth.users') IS NOT NULL,
 'auth_role',EXISTS(SELECT 1 FROM pg_roles WHERE rolname='supabase_auth_admin'),
 'core_rls',(SELECT count(*)=4 AND bool_and(relrowsecurity) FROM pg_class WHERE relnamespace='public'::regnamespace AND relname IN ('students','lessons','payments','teaching_lesson_plans'))
);
ROLLBACK;
'@
$raw=$gate | & docker exec -i -u postgres $db psql -d postgres -U supabase_admin -XqAt -v ON_ERROR_STOP=1
if($LASTEXITCODE -ne 0){throw 'Database safety query failed.'}
$g=($raw -join [Environment]::NewLine) | ConvertFrom-Json
if($g.cron -cne 'off' -or $g.pg_net -ne $false -or $g.tables -ne 48 -or $g.auth_users -ne $true -or $g.auth_role -ne $true -or $g.core_rls -ne $true){throw 'Database safety gate failed. Auth not started.'}
$yaml=@'
services:
  auth:
    image: public.ecr.aws/supabase/gotrue:v2.198.0
    networks: [private]
    ports:
      - '127.0.0.1:55591:9999'
    environment:
      GOTRUE_API_HOST: 0.0.0.0
      GOTRUE_API_PORT: 9999
      API_EXTERNAL_URL: http://127.0.0.1:55591
      GOTRUE_SITE_URL: http://127.0.0.1:8785
      GOTRUE_DB_DRIVER: postgres
      GOTRUE_DB_DATABASE_URL: postgres://supabase_auth_admin:__DB__@db:5432/postgres
      GOTRUE_JWT_SECRET: __JWT__
      GOTRUE_JWT_ADMIN_ROLES: service_role
      GOTRUE_JWT_AUD: authenticated
      GOTRUE_JWT_DEFAULT_GROUP_NAME: authenticated
      GOTRUE_DISABLE_SIGNUP: 'true'
      GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true'
      GOTRUE_EXTERNAL_PHONE_ENABLED: 'false'
      GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED: 'false'
      GOTRUE_MAILER_AUTOCONFIRM: 'true'
      GOTRUE_SECURITY_CAPTCHA_ENABLED: 'false'
'@
$yaml=$yaml.Replace('__DB__','${PP_STAGE_DB_PASSWORD:?}').Replace('__JWT__','${PP_STAGE_JWT_SECRET:?}')
# Accept only the exact previously generated overlay when migrating to internal-only Auth.
$oldYaml=$yaml
$yaml=$yaml.Replace("    ports:`n      - '127.0.0.1:55591:9999'`n",'').Replace("    ports:`r`n      - '127.0.0.1:55591:9999'`r`n",'').Replace('API_EXTERNAL_URL: http://127.0.0.1:55591','API_EXTERNAL_URL: http://127.0.0.1:8785/auth/v1')
if(Test-Path -LiteralPath $overlay){
  $existing=[IO.File]::ReadAllText($overlay)
  if($existing -ceq $oldYaml){[IO.File]::WriteAllText($overlay,$yaml,[Text.Encoding]::ASCII)}
  elseif($existing -cne $yaml){throw 'Existing Auth compose file differs. No overwrite.'}
}else{[IO.File]::WriteAllText($overlay,$yaml,[Text.Encoding]::ASCII)}
if(-not(Test-Path -LiteralPath $authEnv)){
  $bytes=New-Object byte[] 48
  $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
  try{$rng.GetBytes($bytes)}finally{$rng.Dispose()}
  $key=([BitConverter]::ToString($bytes)).Replace('-','').ToLowerInvariant()
  [IO.File]::WriteAllText($authEnv,"PP_STAGE_JWT_SECRET=$key"+[Environment]::NewLine,[Text.Encoding]::ASCII)
  Remove-Variable key,bytes
}
if([IO.File]::ReadAllText($authEnv).Trim() -cnotmatch '^PP_STAGE_JWT_SECRET=[0-9a-f]{96}$'){throw 'Unexpected local Auth environment file.'}
$compose=@('compose','--project-name',$project,'--env-file',$envPath,'--env-file',$authEnv,'-f',$base,'-f',$overlay)
# Validate rendered Auth service without printing its environment (contains local secrets).
$configRaw=& docker @compose config --format json
if($LASTEXITCODE -ne 0){throw 'Compose configuration invalid.'}
$config=($configRaw -join [Environment]::NewLine) | ConvertFrom-Json
$a=$config.services.auth
$hasPorts=($null -ne $a.ports -and @($a.ports).Count -gt 0)
if(@($config.services.PSObject.Properties.Name).Count -ne 2 -or $a.image -cne 'public.ecr.aws/supabase/gotrue:v2.198.0' -or @($a.networks.PSObject.Properties.Name).Count -ne 1 -or -not($a.networks.PSObject.Properties.Name -contains 'private') -or $hasPorts -or $a.environment.API_EXTERNAL_URL -cne 'http://127.0.0.1:8785/auth/v1' -or $config.networks.private.internal -ne $true -or $config.networks.private.name -cne $network -or $a.environment.GOTRUE_DB_DATABASE_URL -cnotmatch '^postgres://supabase_auth_admin:[0-9a-f]{64}@db:5432/postgres$' -or $a.environment.GOTRUE_DISABLE_SIGNUP -cne 'true'){throw 'Rendered Auth configuration failed safety check.'}
Remove-Variable configRaw,config,a
# Change only the isolated local role password, using the DB container's generated secret.
$role=@'
\getenv password POSTGRES_PASSWORD
ALTER ROLE supabase_auth_admin PASSWORD :'password';
'@
$role | & docker exec -i -u postgres $db psql -d postgres -U supabase_admin -Xq -v ON_ERROR_STOP=1
if($LASTEXITCODE -ne 0){throw 'Local Auth database role setup failed.'}
& docker @compose up -d --no-deps --pull never auth
if($LASTEXITCODE -ne 0){throw 'Local Auth start failed. No reset performed.'}
$c=Inspect @('inspect','--type','container',$auth)
Assert-LocalContainer $c 'auth' 'public.ecr.aws/supabase/gotrue:v2.198.0'
if($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0){throw 'Auth must not publish host ports.'}
Remove-Variable c
$healthy=$false
for($i=0;$i -lt 15;$i++){
  $healthRaw=& docker exec $db curl -fs --noproxy '*' --max-time 3 http://auth:9999/health
  if($LASTEXITCODE -eq 0){
    try{
      $health=($healthRaw -join [Environment]::NewLine) | ConvertFrom-Json
      if($health.name -ceq 'GoTrue'){$healthy=$true;break}
    }catch{}
  }
  Start-Sleep -Seconds 1
}
if(-not $healthy){throw 'Internal Auth health endpoint did not respond. Do not start the UI.'}
Write-Output '=== FULL STAGING AUTH ==='
Write-Output 'Local GoTrue: healthy inside isolated Docker network at auth:9999'
Write-Output 'No published Auth ports. Signup disabled; no external auth providers configured.'
Write-Output 'PASS: internal Auth service health. Synthetic accounts and login tests are next; UI remains disabled.'
