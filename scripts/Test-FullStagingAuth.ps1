# Create and test synthetic local teacher accounts only (#301).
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
$credentialsPath=Join-Path $root 'synthetic-teachers.json'
$existing=SqlRead "SELECT count(*) FROM auth.users;"
if(-not(Test-Path -LiteralPath $credentialsPath)){
  if([int]$existing -ne 0){throw 'Existing synthetic users without saved credentials. No password reset.'}
  $accounts=@(
    @{email='teacher-a@example.invalid';password=('Stage-Aa1-'+(New-Hex 16))},
    @{email='teacher-b@example.invalid';password=('Stage-Bb2-'+(New-Hex 16))}
  )
  [IO.File]::WriteAllText($credentialsPath,($accounts | ConvertTo-Json -Depth 4),[Text.Encoding]::ASCII)
}
$parsedAccounts=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($credentialsPath))
$accounts=@($parsedAccounts)
Remove-Variable parsedAccounts
if($accounts.Count -ne 2 -or $accounts[0].email -cne 'teacher-a@example.invalid' -or $accounts[1].email -cne 'teacher-b@example.invalid' -or @($accounts | Where-Object {$_.password -cnotmatch '^Stage-[AB][ab][12]-[0-9a-f]{32}$'}).Count){throw 'Unexpected local credentials file.'}
$service=New-LocalJwt 'service_role'
$anon=New-LocalJwt 'anon'
$ids=@()
foreach($account in $accounts){
  $email=$account.email
  $id=SqlRead "SELECT id FROM auth.users WHERE email='$email';"
  if(-not $id){
    $created=Call-Auth '/admin/users' $service @{email=$email;password=$account.password;email_confirm=$true;user_metadata=@{full_name=($email.Split('@')[0])}}
    if($created.status -notin @(200,201)){throw "Synthetic account creation failed (HTTP $($created.status)). No reset performed."}
    $id=SqlRead "SELECT id FROM auth.users WHERE email='$email';"
  }
  if($id -cnotmatch '^[0-9a-f-]{36}$'){throw 'Synthetic account identity unavailable.'}
  $login=Call-Auth '/token?grant_type=password' $anon @{email=$email;password=$account.password}
  if($login.status -ne 200 -or $login.data.user.id -cne $id -or $login.data.user.role -cne 'authenticated' -or -not $login.data.access_token){throw "Synthetic login failed (HTTP $($login.status))."}
  $bad=Call-Auth '/token?grant_type=password' $anon @{email=$email;password=('Invalid-'+(New-Hex 16))}
  if($bad.status -notin @(400,401,403) -or $bad.data.access_token){throw 'Wrong-password rejection failed.'}
  $ids+=$id
  Write-Output "PASS: $email real login and wrong-password rejection."
  Remove-Variable login,bad
}
if($ids[0] -eq $ids[1] -or [int](SqlRead 'SELECT count(*) FROM auth.users;') -ne 2){throw 'Unexpected synthetic user count.'}
Write-Output 'PASS: two separate synthetic teacher accounts. No admin role assigned yet.'
Write-Output 'Credentials saved locally in FullStaging\synthetic-teachers.json. Do not share that file.'
Write-Output 'REST, Storage, Realtime and UI remain disabled.'
