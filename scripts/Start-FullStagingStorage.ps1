# Start isolated private Storage and test teacher ownership (#301).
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
foreach($peer in $n.Containers.PSObject.Properties.Value){if($peer.Name -cnotin @($db,$auth,$rest,$storage)){throw 'Unexpected staging network peer.'}}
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
$c=Inspect @('inspect','--type','container',$rest)
Assert-LocalContainer $c 'rest' 'public.ecr.aws/supabase/postgrest:v16.6'
if(-not $c.State.Running -or ($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0) -or $c.Config.Env -cnotcontains "PGRST_JWT_SECRET=$key"){throw 'REST safety check failed.'}
Remove-Variable c
$storageOverlay=Join-Path $root 'compose.storage.yml'
$restOverlay=Join-Path $root 'compose.rest.yml'
$storageEnv=Join-Path $root 'storage.env'
$volume='pp-full-staging-storage-data'
$names=@(& docker ps -a --format '{{.Names}}')
if($LASTEXITCODE -ne 0){throw 'Cannot list containers.'}
$volumes=@(& docker volume ls --format '{{.Name}}')
if($LASTEXITCODE -ne 0){throw 'Cannot list volumes.'}
function Assert-StorageVolume{
  $v=Inspect @('volume','inspect',$volume)
  if($v.Labels.'com.docker.compose.project' -cne $project -or $v.Labels.'com.docker.compose.volume' -cne 'storage_data' -or $v.Driver -cne 'local'){throw 'Unexpected Storage volume.'}
}
function Assert-Storage($c){
  Assert-LocalContainer $c 'storage' 'public.ecr.aws/supabase/storage-api:v1.98.8'
  if(($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0) -or $c.Config.Env -cnotcontains "AUTH_JWT_SECRET=$key" -or $c.Config.Env -cnotcontains 'POSTGREST_URL=http://rest:3000' -or $c.Config.Env -cnotcontains 'STORAGE_BACKEND=file' -or -not (@($c.Config.Env | Where-Object {$_ -cmatch '^DATABASE_URL=postgres://supabase_storage_admin:[0-9a-f]{64}@db:5432/postgres$'}).Count -eq 1)){throw 'Unexpected Storage configuration.'}
  $mounts=@($c.Mounts | Where-Object {$_.Destination -eq '/var/lib/storage'})
  if($mounts.Count -ne 1 -or $mounts[0].Type -cne 'volume' -or $mounts[0].Name -cne $volume){throw 'Unexpected Storage mount.'}
}
if($volumes -ccontains $volume){Assert-StorageVolume}
if($names -ccontains $storage){
  $c=Inspect @('inspect','--type','container',$storage)
  Assert-Storage $c
  Remove-Variable c
}
if((($names -ccontains $storage) -or ($volumes -ccontains $volume)) -and (-not(Test-Path -LiteralPath $storageEnv) -or -not(Test-Path -LiteralPath $storageOverlay))){throw 'Existing Storage without original configuration. No reset.'}
function New-StorageJwt([string]$role){
  $now=[long]([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
  $h=B64Url ([Text.Encoding]::UTF8.GetBytes('{"alg":"HS256","typ":"JWT"}'))
  $p=B64Url ([Text.Encoding]::UTF8.GetBytes((@{role=$role;iss='supabase';iat=$now;exp=($now+31536000)} | ConvertTo-Json -Compress)))
  $mac=New-Object System.Security.Cryptography.HMACSHA256
  try{$mac.Key=[Text.Encoding]::UTF8.GetBytes($key);$sig=B64Url ($mac.ComputeHash([Text.Encoding]::UTF8.GetBytes("$h.$p")))}finally{$mac.Dispose()}
  return "$h.$p.$sig"
}
if(-not(Test-Path -LiteralPath $storageEnv)){
  $anonStorage=New-StorageJwt 'anon'
  $serviceStorage=New-StorageJwt 'service_role'
  [IO.File]::WriteAllText($storageEnv,("PP_STAGE_STORAGE_ANON=$anonStorage"+[Environment]::NewLine+"PP_STAGE_STORAGE_SERVICE=$serviceStorage"+[Environment]::NewLine),[Text.Encoding]::ASCII)
  Remove-Variable anonStorage,serviceStorage
}
$lines=@([IO.File]::ReadAllLines($storageEnv))
if($lines.Count -ne 2 -or $lines[0] -cnotmatch '^PP_STAGE_STORAGE_ANON=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' -or $lines[1] -cnotmatch '^PP_STAGE_STORAGE_SERVICE=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'){throw 'Unexpected Storage environment file.'}
Remove-Variable lines
$yaml=@'
services:
  storage:
    image: public.ecr.aws/supabase/storage-api:v1.98.8
    networks: [private]
    environment:
      DATABASE_URL: postgres://supabase_storage_admin:__DB__@db:5432/postgres
      POSTGREST_URL: http://rest:3000
      AUTH_JWT_SECRET: __JWT__
      ANON_KEY: __ANON__
      SERVICE_KEY: __SERVICE__
      STORAGE_BACKEND: file
      FILE_STORAGE_BACKEND_PATH: /var/lib/storage
      GLOBAL_S3_BUCKET: synthetic
      TENANT_ID: full-staging
      REGION: local
      FILE_SIZE_LIMIT: 104857600
    volumes:
      - storage_data:/var/lib/storage
volumes:
  storage_data:
    name: pp-full-staging-storage-data
'@
$yaml=$yaml.Replace('__DB__','${PP_STAGE_DB_PASSWORD:?}').Replace('__JWT__','${PP_STAGE_JWT_SECRET:?}').Replace('__ANON__','${PP_STAGE_STORAGE_ANON:?}').Replace('__SERVICE__','${PP_STAGE_STORAGE_SERVICE:?}')
if(Test-Path -LiteralPath $storageOverlay){
  if([IO.File]::ReadAllText($storageOverlay) -cne $yaml){throw 'Existing Storage compose differs. No overwrite.'}
}else{[IO.File]::WriteAllText($storageOverlay,$yaml,[Text.Encoding]::ASCII)}
$compose=@('compose','--project-name',$project,'--env-file',$envPath,'--env-file',$authEnv,'--env-file',$storageEnv,'-f',$base,'-f',$overlay,'-f',$restOverlay,'-f',$storageOverlay)
$configRaw=& docker @compose config --format json
if($LASTEXITCODE -ne 0){throw 'Compose configuration invalid.'}
$config=($configRaw -join [Environment]::NewLine) | ConvertFrom-Json
$a=$config.services.storage
if(@($config.services.PSObject.Properties.Name).Count -ne 4 -or $a.image -cne 'public.ecr.aws/supabase/storage-api:v1.98.8' -or @($a.networks.PSObject.Properties.Name).Count -ne 1 -or $a.networks.PSObject.Properties.Name -cnotcontains 'private' -or ($null -ne $a.ports -and @($a.ports).Count -gt 0) -or $config.networks.private.internal -ne $true -or $config.networks.private.name -cne $network -or $a.environment.DATABASE_URL -cnotmatch '^postgres://supabase_storage_admin:[0-9a-f]{64}@db:5432/postgres$' -or $a.environment.AUTH_JWT_SECRET -cne $key -or $a.environment.POSTGREST_URL -cne 'http://rest:3000' -or $a.environment.STORAGE_BACKEND -cne 'file'){throw 'Rendered Storage configuration failed safety check.'}
Remove-Variable configRaw,config,a
$role=@'
\getenv password POSTGRES_PASSWORD
ALTER ROLE supabase_storage_admin PASSWORD :'password';
'@
$role | & docker exec -i -u postgres $db psql -d postgres -U supabase_admin -Xq -v ON_ERROR_STOP=1
if($LASTEXITCODE -ne 0){throw 'Local Storage database role setup failed.'}
& docker @compose up -d --no-deps --pull never storage
if($LASTEXITCODE -ne 0){throw 'Local Storage start failed. No reset.'}
$c=Inspect @('inspect','--type','container',$storage)
Assert-Storage $c
if(-not $c.State.Running){throw 'Storage not running.'}
Remove-Variable c
Assert-StorageVolume
$healthy=$false
for($i=0;$i -lt 30;$i++){
  $healthRaw=& docker exec $db curl -fs --noproxy '*' --max-time 3 http://storage:5000/status
  if($LASTEXITCODE -eq 0){$healthy=$true;break}
  Start-Sleep -Seconds 1
}
if(-not $healthy){throw 'Storage health check failed. UI remains disabled.'}
$gate=SqlRead @'
SELECT jsonb_build_object('objects',to_regclass('storage.objects') IS NOT NULL,'buckets',to_regclass('storage.buckets') IS NOT NULL,'foldername',to_regprocedure('storage.foldername(text)') IS NOT NULL);
'@
$g=$gate | ConvertFrom-Json
if(-not($g.objects -and $g.buckets -and $g.foldername)){throw 'Storage schema not initialized.'}
Write-Output 'PASS: internal Storage service and dedicated volume; no host ports.'
# Local-only conservative bucket policies. No student signer or anonymous media access yet.
$sql=@'
BEGIN;
DO $$
BEGIN
 IF current_setting('cron.launch_active_jobs',true) IS DISTINCT FROM 'off'
 OR EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net')
 OR EXISTS(SELECT 1 FROM storage.buckets WHERE id NOT IN ('classroom-images','classroom-media'))
 OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
   AND policyname NOT IN ('pp_stage_owner_read','pp_stage_owner_insert','pp_stage_owner_delete','pp_stage_owner_guard','pp_stage_anon_guard'))
 THEN RAISE EXCEPTION 'Unexpected staging storage state'; END IF;
END $$;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('classroom-images','classroom-images',false,10485760,ARRAY['image/png','image/jpeg','image/webp','image/gif']),
 ('classroom-media','classroom-media',false,104857600,ARRAY['audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/ogg','audio/webm','audio/mp4','audio/aac','audio/flac','video/mp4','video/webm','video/ogg'])
ON CONFLICT(id) DO NOTHING;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM storage.buckets WHERE public OR id NOT IN ('classroom-images','classroom-media'))
 THEN RAISE EXCEPTION 'Unexpected bucket visibility'; END IF;
END $$;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pp_stage_owner_read ON storage.objects;
DROP POLICY IF EXISTS pp_stage_owner_insert ON storage.objects;
DROP POLICY IF EXISTS pp_stage_owner_delete ON storage.objects;
DROP POLICY IF EXISTS pp_stage_owner_guard ON storage.objects;
DROP POLICY IF EXISTS pp_stage_anon_guard ON storage.objects;
CREATE POLICY pp_stage_owner_guard ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
 USING(bucket_id IN ('classroom-images','classroom-media') AND (storage.foldername(name))[1]=auth.uid()::text)
 WITH CHECK(bucket_id IN ('classroom-images','classroom-media') AND (storage.foldername(name))[1]=auth.uid()::text);
CREATE POLICY pp_stage_owner_read ON storage.objects FOR SELECT TO authenticated
 USING(bucket_id IN ('classroom-images','classroom-media') AND (storage.foldername(name))[1]=auth.uid()::text);
CREATE POLICY pp_stage_owner_insert ON storage.objects FOR INSERT TO authenticated
 WITH CHECK(bucket_id IN ('classroom-images','classroom-media') AND (storage.foldername(name))[1]=auth.uid()::text AND
 (bucket_id<>'classroom-images' OR array_length(storage.foldername(name),1)=1));
CREATE POLICY pp_stage_owner_delete ON storage.objects FOR DELETE TO authenticated
 USING(bucket_id IN ('classroom-images','classroom-media') AND (storage.foldername(name))[1]=auth.uid()::text);
CREATE POLICY pp_stage_anon_guard ON storage.objects AS RESTRICTIVE FOR ALL TO anon USING(false) WITH CHECK(false);
COMMIT;
'@
$sql | & docker exec -i -u postgres $db psql -d postgres -U supabase_admin -Xq -v ON_ERROR_STOP=1
if($LASTEXITCODE -ne 0){throw 'Local bucket policy setup failed.'}
$credentialsPath=Join-Path $root 'synthetic-teachers.json'
$accounts=@((ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($credentialsPath))))
if($accounts.Count -ne 2 -or $accounts[0].email -cne 'teacher-a@example.invalid' -or $accounts[1].email -cne 'teacher-b@example.invalid' -or @($accounts | Where-Object {$_.password -cnotmatch '^Stage-[AB][ab][12]-[0-9a-f]{32}$'}).Count){throw 'Unexpected local credentials file.'}
$anon=New-LocalJwt 'anon'
$tokens=@()
$teachers=@()
foreach($account in $accounts){
  $login=Call-Auth '/token?grant_type=password' $anon @{email=$account.email;password=$account.password}
  if($login.status -ne 200 -or $login.data.user.role -cne 'authenticated' -or $login.data.user.email -cne $account.email -or $login.data.user.id -cnotmatch '^[0-9a-f-]{36}$' -or -not $login.data.access_token){throw 'Synthetic login failed.'}
  $teachers+=$login.data.user.id
  $tokens+=$login.data.access_token
}
if($teachers[0] -eq $teachers[1]){throw 'Teacher identity collision.'}
$testId=[guid]::NewGuid().ToString()
$testPath='/tmp/pp301-storage-'+$testId+'.png'
$hostPath=Join-Path ([IO.Path]::GetTempPath()) ('pp301-storage-'+$testId+'.png')
function Call-Storage([string]$method,[string]$path,[string]$jwt,[bool]$upload=$false){
  if($method -cnotin @('GET','POST','DELETE') -or $path -cnotmatch '^/object/(authenticated/)?classroom-images/[0-9a-f-]{36}/[0-9a-f-]{36}\.png$'){throw 'Unexpected Storage test route.'}
  $cfg=@(
    ('url = "http://storage:5000'+$path+'"'),
    ('request = "'+$method+'"'),
    ('header = "Authorization: Bearer '+$jwt+'"'),
    ('header = "apikey: '+$jwt+'"')
  )
  if($upload){$cfg+=@('header = "Content-Type: image/png"',('data-binary = "@'+$testPath+'"'))}
  $raw=@(($cfg -join [Environment]::NewLine) | & docker exec -i $db curl -sS --noproxy '*' --max-time 15 --config - --output /dev/null --write-out '%{http_code}')
  if($LASTEXITCODE -ne 0 -or $raw.Count -ne 1){throw 'Internal Storage request failed.'}
  return [int]$raw[0]
}
try{
  [IO.File]::WriteAllBytes($hostPath,[Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0uQAAAAASUVORK5CYII='))
  & docker cp $hostPath ("$db"+':'+$testPath)
  if($LASTEXITCODE -ne 0){throw 'Cannot copy synthetic image.'}
  $path='/object/classroom-images/'+$teachers[0]+'/'+$testId+'.png'
  $readPath=$path.Replace('/object/','/object/authenticated/')
  $uploaded=Call-Storage 'POST' $path $tokens[0] $true
  if($uploaded -notin @(200,201)){throw "Own image upload failed (HTTP $uploaded)."}
  if((Call-Storage 'GET' $readPath $tokens[0]) -ne 200){throw 'Own image read failed.'}
  if((Call-Storage 'GET' $readPath $tokens[1]) -notin @(400,401,403,404)){throw 'Cross-tenant image read not denied.'}
  if((Call-Storage 'GET' $readPath $anon) -notin @(400,401,403,404)){throw 'Anonymous image read not denied.'}
  if((Call-Storage 'DELETE' $path $tokens[0]) -notin @(200,204)){throw 'Own image delete failed.'}
  Write-Output 'PASS: private image upload, own read and delete; peer and anon read denied.'
}finally{
  Remove-Item -LiteralPath $hostPath -ErrorAction SilentlyContinue
  & docker exec $db rm -f -- $testPath
}
Write-Output 'Student media signer, Realtime, admin and UI remain pending.'
