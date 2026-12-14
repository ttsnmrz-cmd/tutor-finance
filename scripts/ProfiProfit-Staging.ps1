# ProfiProfit full staging desktop launcher. Only reviewed, immutable frontend snapshots.
param([switch]$Install)
$ErrorActionPreference='Stop'
$root=Join-Path $env:LOCALAPPDATA 'ProfiProfit\FullStaging'
$launcher=Join-Path $root 'Launcher'
$catalogPath=Join-Path $launcher 'approved-versions.json'
$installedPath=Join-Path $launcher 'ProfiProfit-Staging.ps1'
$seed=@'
{
  "schema": 1,
  "repository": "ttsnmrz-cmd/tutor-finance",
  "entries": [
    {
      "pr": 326,
      "head": "ab79d348b7c980d6b480560d4eace2afda1a76f6",
      "base": "adc819ec8c7f4bbd71a4031ad4a6657c05fbb90f",
      "digest": "351ea3b66b790350e1b2c49fc72464b8195bf751f922a3e6b3c41e6e1278d526",
      "run": 47539262580,
      "artifact": 15940458113,
      "title": "Builder: align dialog actions and add exercise shortcut",
      "status": "accepted_snapshot",
      "files": [
        "404.html",
        "index.html",
        "legacy/ProfiProfit-logo-dark.svg",
        "legacy/ProfoProfit_logo svg.svg",
        "legacy/ProfoProfit_logo.svg",
        "legacy/classroom-assets/classroom.css",
        "legacy/classroom-assets/classroom.js",
        "legacy/css/classroom-redesign.css",
        "legacy/css/design-system.css",
        "legacy/css/landing-approved.css",
        "legacy/css/style.css",
        "legacy/favicon-contrast.svg",
        "legacy/js/app.js",
        "legacy/js/calendar-live-entry.js",
        "legacy/js/calendar.js",
        "legacy/js/config.js",
        "legacy/js/content-skeleton.js",
        "legacy/js/i18n.js",
        "legacy/js/lesson-feedback.js",
        "legacy/js/lessons.js",
        "legacy/js/native-live-notes.js",
        "legacy/js/native-materials.js",
        "legacy/js/payment-creation.js",
        "legacy/js/platform-access.js",
        "legacy/js/platform-admin.js",
        "legacy/js/sidebar-toggle.js",
        "legacy/js/students.js",
        "legacy/js/system-health.js",
        "legacy/logo-dark.svg",
        "legacy/logo-silver-light.svg",
        "legacy/logo.png"
      ]
    }
  ]
}
'@
if(-not(Test-Path -LiteralPath (Join-Path $root 'compose.edit-name.yml'))){throw 'The validated editing staging stack must be installed first.'}
if($Install){
 $null=New-Item -ItemType Directory -Path $launcher -Force
 if($PSCommandPath -cne $installedPath){Copy-Item -LiteralPath $PSCommandPath -Destination $installedPath -Force}
 if(-not(Test-Path -LiteralPath $catalogPath)){[IO.File]::WriteAllText($catalogPath,$seed,(New-Object Text.UTF8Encoding($false)))}
 $desktop=[Environment]::GetFolderPath('DesktopDirectory')
 if(-not(Test-Path -LiteralPath $desktop)){throw 'Windows desktop directory not found.'}
 $shell=New-Object -ComObject WScript.Shell
 $link=$shell.CreateShortcut((Join-Path $desktop 'ProfiProfit Staging.lnk'))
 $link.TargetPath=Join-Path $PSHOME 'powershell.exe'
 $link.Arguments='-NoProfile -STA -ExecutionPolicy Bypass -File "'+$installedPath+'"'
 $link.WorkingDirectory=$launcher
 $link.Description='ProfiProfit isolated local staging: approved website versions'
 $link.IconLocation=(Join-Path $env:SystemRoot 'System32\shell32.dll')+',220'
 $link.Save()
 Write-Host 'PASS: ProfiProfit Staging desktop shortcut installed.'
 Start-Process -FilePath $link.TargetPath -ArgumentList $link.Arguments
 return
}
if(-not(Test-Path -LiteralPath $catalogPath)){throw 'Run once with -Install to install the trusted launcher and catalog.'}
function StageFolder($entry){return ('site-pr'+[int]$entry.pr+'-'+$entry.head.Substring(0,12))}
function StageMarker($entry){return ('LOCAL STAGING - PR #'+[int]$entry.pr+' - '+$entry.head.Substring(0,12))}
function Assert-ReviewFresh($entry){
 if($entry.status -ceq 'accepted_snapshot'){return}
 if($entry.status -cne 'reviewed_snapshot'){throw 'Unknown approval state.'}
 $review=[DateTimeOffset]::Parse([string]$entry.reviewed_at,[Globalization.CultureInfo]::InvariantCulture)
 if($review -gt [DateTimeOffset]::UtcNow.AddMinutes(5) -or $review -lt [DateTimeOffset]::UtcNow.AddHours(-24)){throw 'Review expired. Ask for a fresh GitHub review and catalog before activating this PR.'}
}
function Read-Catalog([string]$file){
 $item=Get-Item -LiteralPath $file
 if($item.Length -gt 262144){throw 'Catalog too large.'}
 $c=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($file))
 if($c.schema -ne 1 -or $c.repository -cne 'ttsnmrz-cmd/tutor-finance' -or @($c.entries).Count -gt 50 -or @($c.entries).Count -lt 1){throw 'Invalid reviewed catalog.'}
 $seen=@{}
 foreach($e in @($c.entries)){
  if([string]$e.pr -cnotmatch '^[1-9][0-9]{0,8}$' -or $e.head -cnotmatch '^[0-9a-f]{40}$' -or $e.base -cnotmatch '^[0-9a-f]{40}$' -or $e.digest -cnotmatch '^[0-9a-f]{64}$' -or [string]$e.run -cnotmatch '^[1-9][0-9]{0,15}$' -or [string]$e.artifact -cnotmatch '^[1-9][0-9]{0,15}$' -or $e.status -cnotin @('accepted_snapshot','reviewed_snapshot') -or -not $e.title -or $e.title.Length -gt 160 -or @($e.files).Count -lt 15 -or @($e.files).Count -gt 80){throw 'Invalid approved version entry.'}
  if($e.status -ceq 'reviewed_snapshot'){try{$null=[DateTimeOffset]::Parse([string]$e.reviewed_at)}catch{throw 'Missing review timestamp.'}}
  $id=StageFolder $e
  if($seen.ContainsKey($id)){throw 'Duplicate catalog version.'}
  $seen[$id]=$true
  $seenFiles=@{}
  foreach($p in @($e.files)){
   if($p -cnotmatch '^(index|404)\.html$|^legacy/(js/[A-Za-z0-9_-]+\.js|css/[A-Za-z0-9_-]+\.css|classroom-assets/classroom\.(js|css)|[A-Za-z0-9 _-]+\.(svg|png))$' -or $seenFiles.ContainsKey($p)){throw 'Unexpected or duplicate website path.'}
   $seenFiles[$p]=$true
  }
  foreach($p in @('index.html','404.html','legacy/js/config.js','legacy/js/app.js','legacy/classroom-assets/classroom.js','legacy/classroom-assets/classroom.css','legacy/logo.png')){
   if($e.files -cnotcontains $p){throw 'Required frontend file missing.'}
  }
 }
 return $c
}

function Prepare-StagePackage($entry,[string]$Archive){
$ErrorActionPreference='Stop'
$revision=[string]$entry.head
$baseRevision=[string]$entry.base
$root=Join-Path $env:LOCALAPPDATA 'ProfiProfit\FullStaging'
$baseline=Join-Path $root 'site-prepared-f75a5a081f0a'
$destination=Join-Path $root (StageFolder $entry)
$Digest=[string]$entry.digest
if($Digest -cnotmatch '^(sha256:)?[0-9a-f]{64}$'){throw 'Expected verified artifact SHA256 digest.'}
$digestValue=$Digest.Replace('sha256:','')
if(-not $Archive){
  throw 'Select the approved package ZIP first.'
}
if(-not(Test-Path -LiteralPath $Archive -PathType Leaf)){throw 'Download the reviewed artifact ZIP into Downloads without extracting.'}
if((Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash.ToLowerInvariant() -cne $digestValue){throw 'Artifact archive digest mismatch. Nothing changed.'}
if(Test-Path -LiteralPath $destination){throw 'This immutable prepared PR version already exists. No overwrite.'}
$expected=@($entry.files)
$temp=$destination+'.tmp-'+[guid]::NewGuid().ToString('N')
Add-Type -AssemblyName System.IO.Compression.FileSystem
$null=New-Item -ItemType Directory -Path $temp
$zip=$null
try{
 $zip=[IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Archive).Path)
 $entries=@($zip.Entries | Where-Object {$_.Name -ne ''})
 if($entries.Count -ne ($expected.Count+1) -or @($entries | Where-Object {$_.FullName -cnotin ($expected+@('package-manifest.json'))}).Count){throw 'Unexpected package contents.'}
 $me=@($entries | Where-Object {$_.FullName -ceq 'package-manifest.json'})
 if($me.Count -ne 1 -or $me[0].Length -gt 65536){throw 'Invalid package manifest.'}
 $reader=New-Object IO.StreamReader($me[0].Open())
 try{$package=ConvertFrom-Json -InputObject ($reader.ReadToEnd())}finally{$reader.Dispose()}
 if($package.pr -ne [int]$entry.pr -or $package.sha -cne $revision -or $package.base -cne $baseRevision -or @($package.files).Count -ne $expected.Count){throw 'Wrong PR artifact.'}
 foreach($path in $expected){
  $zipEntry=@($entries | Where-Object {$_.FullName -ceq $path})
  $record=@($package.files | Where-Object {$_.path -ceq $path})
  if($zipEntry.Count -ne 1 -or $record.Count -ne 1 -or $zipEntry[0].Length -gt 20000000 -or $record[0].sha256 -cnotmatch '^[0-9a-f]{64}$'){throw 'Missing, duplicate or invalid package file.'}
  $target=Join-Path $temp ($path.Replace('/','\'))
  $null=New-Item -ItemType Directory -Path ([IO.Path]::GetDirectoryName($target)) -Force
  $inputStream=$zipEntry[0].Open();$outputStream=[IO.File]::Create($target)
  try{$inputStream.CopyTo($outputStream)}finally{$inputStream.Dispose();$outputStream.Dispose()}
  if((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant() -cne $record[0].sha256){throw 'Package file digest mismatch.'}
 }
 $zip.Dispose();$zip=$null
  # The diagnostic gateway is deliberately unchanged. This copy is not exposed yet.
  $utf8=New-Object Text.UTF8Encoding($false)
  function Read-Text([string]$p){return [IO.File]::ReadAllText((Join-Path $temp $p))}
  function Write-Text([string]$p,[string]$s){[IO.File]::WriteAllText((Join-Path $temp $p),$s,$utf8)}
  function Replace-Once([string]$s,[string]$old,[string]$new){
    if(([regex]::Matches($s,[regex]::Escape($old))).Count -ne 1){throw 'Expected frontend source anchor differs; no snapshot published.'}
    return $s.Replace($old,$new)
  }
  $anonPath=Join-Path $root 'storage.env'
  $anonLines=@([IO.File]::ReadAllLines($anonPath) | Where-Object {$_ -cmatch '^PP_STAGE_STORAGE_ANON=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'})
  if($anonLines.Count -ne 1){throw 'Local anonymous JWT unavailable.'}
  $anon=$anonLines[0].Substring('PP_STAGE_STORAGE_ANON='.Length)
  $parts=$anon.Split('.')
  $payload=$parts[1].Replace('-','+').Replace('_','/')
  while(($payload.Length % 4) -ne 0){$payload+='='}
  $claims=ConvertFrom-Json -InputObject ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($payload)))
  if($claims.role -cne 'anon' -or $claims.iss -cne 'supabase' -or [long]$claims.exp -le [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()){throw 'Local anon JWT claim check failed.'}
  $jwtEnv=[IO.File]::ReadAllText((Join-Path $root 'auth.env')).Trim()
  if($jwtEnv -cnotmatch '^PP_STAGE_JWT_SECRET=[0-9a-f]{96}$'){throw 'Unexpected local JWT config.'}
  $mac=New-Object Security.Cryptography.HMACSHA256
  try{
    $mac.Key=[Text.Encoding]::UTF8.GetBytes($jwtEnv.Substring('PP_STAGE_JWT_SECRET='.Length))
    $signature=[Convert]::ToBase64String($mac.ComputeHash([Text.Encoding]::UTF8.GetBytes($parts[0]+'.'+$parts[1]))).TrimEnd('=').Replace('+','-').Replace('/','_')
    if($signature -cne $parts[2]){throw 'Local anonymous JWT signature check failed.'}
  }finally{$mac.Dispose()}
  Remove-Variable jwtEnv,signature
  $cfg=Read-Text 'legacy\js\config.js'
  $cfg=[regex]::Replace($cfg,"(?m)^const SUPABASE_URL = '[^']+';","const SUPABASE_URL = 'http://127.0.0.1:8785';")
  $cfg=[regex]::Replace($cfg,"(?m)^const SUPABASE_KEY = '[^']+';","const SUPABASE_KEY = '$anon';")
  $cfg=[regex]::Replace($cfg,"(?m)^const AUTH_SITE_URL = '[^']+';","const AUTH_SITE_URL = 'http://127.0.0.1:8785/';")
  if($cfg -notmatch "const SUPABASE_URL = 'http://127\.0\.0\.1:8785';" -or -not $cfg.Contains("const SUPABASE_KEY = '$anon';") -or $cfg -match 'supabase\.co|github\.io|sb_publishable_'){throw 'Local config rewrite failed.'}
  $cfg="if(location.origin !== 'http://127.0.0.1:8785') throw new Error('Local staging origin required');"+[Environment]::NewLine+$cfg
  Write-Text 'legacy\js\config.js' $cfg
  foreach($path in @('index.html','404.html')){
    $html=Read-Text $path
    $html=Replace-Once $html 'https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4' '/__stage/tailwind.js'
    $html=Replace-Once $html 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2' '/__stage/supabase.js'
    $html=Replace-Once $html '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstileLoad&render=explicit" async defer></script>' '<!-- Local staging: external CAPTCHA disabled. -->'
    $html=[regex]::Replace($html,'(?i)\bhref="https?://[^"]+"','href="#"')
    $html=[regex]::Replace($html,'(?i)\bsrc="https?://[^"]+"','src="/legacy/logo.png"')
    $html=Replace-Once $html '<title>ProfiProfit</title>' '<title>ProfiProfit - LOCAL STAGING</title>'
    $banner=StageMarker $entry
    $html=[regex]::Replace($html,'(?i)(<body\b[^>]*>)',('$1<div style="position:fixed;bottom:0;left:0;z-index:2147483647;background:#A66B00;color:white;padding:3px 8px;font:12px sans-serif;pointer-events:none">'+$banner+'</div>'),1)
    if($html -match '(?i)<script[^>]+src="https?://' -or $html -match '(?i)<link[^>]+href="https?://'){throw 'Remote scripts/styles remain.'}
    $html=[regex]::Replace($html,'(/legacy/classroom-assets/classroom\.(?:js|css)\?v=)[^"\s<>]+',{param($m) $m.Groups[1].Value+$revision.Substring(0,12)})
    Write-Text $path $html
  }
  $app=Read-Text 'legacy\js\app.js'
  $app=Replace-Once $app 'async function loginTeacher(){' 'async function loginTeacher(){'
  $start=$app.IndexOf('async function loginTeacher(){')
  $end=$app.IndexOf('async function loginWithGoogle(){',$start)
  if($start -lt 0 -or $end -le $start){throw 'Login source boundaries changed.'}
  $login=$app.Substring($start,$end-$start)
  $gate='(?s)  if\(!turnstileRegisterToken\)\{\s*renderTurnstileWidget\(\);\s*errorEl\.textContent=.*?;\s*return;\s*\}'
  if(([regex]::Matches($login,$gate)).Count -ne 1){throw 'Local login CAPTCHA anchor changed.'}
  $login=[regex]::Replace($login,$gate,"  // Local-only Auth service has CAPTCHA disabled.")
  $login=[regex]::Replace($login,',\s*options:\{captchaToken:turnstileRegisterToken\}','')
  if($login -match 'captchaToken:turnstileRegisterToken'){throw 'Local login options rewrite failed.'}
  $app=$app.Substring(0,$start)+$login+$app.Substring($end)
  $app=Replace-Once $app 'async function loginWithGoogle(){' "async function loginWithGoogle(){ return; // Local staging: external OAuth disabled."
  $app=Replace-Once $app 'async function registerTeacher(){' "async function registerTeacher(){ return; // Local staging: self-registration disabled."
  Write-Text 'legacy\js\app.js' $app

 # Use previously verified local vendor assets only, never remote scripts.
 $vendorRecords=@((ConvertFrom-Json -InputObject ([IO.File]::ReadAllText((Join-Path $baseline '__stage\vendor-manifest.json')))))
 if($vendorRecords.Count -ne 2){throw 'Baseline vendors missing.'}
 $vendorFolder=Join-Path $temp '__stage'
 $null=New-Item -ItemType Directory -Path $vendorFolder
 foreach($name in @('tailwind.js','supabase.js')){
  $v=@($vendorRecords | Where-Object {$_.file -ceq $name})
  $src=Join-Path $baseline ('__stage\'+$name)
  if($v.Count -ne 1 -or (Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash.ToLowerInvariant() -cne $v[0].sha256){throw 'Baseline vendor hash mismatch.'}
  Copy-Item -LiteralPath $src -Destination (Join-Path $vendorFolder $name)
 }
 $files=@(Get-ChildItem -LiteralPath $temp -Recurse -File | ForEach-Object {
  @{path=$_.FullName.Substring($temp.Length+1).Replace('\','/');sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()}
 })
 $meta=@{pr=[int]$entry.pr;source_sha=$revision;base_sha=$baseRevision;artifact_sha256=$digestValue;files=$files;state='prepared_not_served';local_origin='http://127.0.0.1:8785'}
 [IO.File]::WriteAllText((Join-Path $temp 'staging-manifest.json'),($meta | ConvertTo-Json -Depth 5),$utf8)
 Move-Item -LiteralPath $temp -Destination $destination
 Write-Host 'PASS: approved artifact digest, site files, rebuilt Classroom and local vendors verified.'
 Write-Output 'PASS: local-only config and staging banner prepared. Current site unchanged.'
 Write-Output "Prepared SHA: $revision"
}finally{
 if($zip){$zip.Dispose()}
 if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp -Recurse -Force}
}

}
function Switch-StageVersion($selected,$catalog){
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
 'unexpected_users',(SELECT count(*) FROM auth.users WHERE email IS NULL OR email NOT IN ('teacher-a@example.invalid','teacher-b@example.invalid','admin@example.invalid')));
ROLLBACK;
'@
$g=$gate | ConvertFrom-Json
if($g.cron -cne 'off' -or $g.pg_net -ne $false -or $g.tables -ne 49 -or $g.unexpected_users -ne 0){throw 'Database gate failed; no users created.'}

foreach($spec in @(@{name=$rest;service='rest';image='public.ecr.aws/supabase/postgrest:v16.6'},@{name=$storage;service='storage';image='public.ecr.aws/supabase/storage-api:v1.98.8'},@{name=$realtime;service='realtime';image='supabase/realtime:v2.177.1'})){
  $c=Inspect @('inspect','--type','container',$spec.name)
  Assert-LocalContainer $c $spec.service $spec.image
  if(-not $c.State.Running -or ($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0)){throw 'Existing service isolation failed.'}
  Remove-Variable c
}
if([int](SqlRead 'SELECT count(*) FROM auth.users;') -ne 3){throw 'Expected exactly three synthetic Auth users.'}


$gatewayOverlay=Join-Path $root 'compose.gateway.yml'
$gatewayConfig=Join-Path $root 'gateway-health.conf'
$imageFile=Join-Path $root 'gateway-image.txt'
$image=[IO.File]::ReadAllText($imageFile).Trim()
if($image -cnotmatch '^(docker\.io/library/)?nginx@sha256:[0-9a-f]{64}$'){throw 'Unexpected gateway image pin.'}
$img=Inspect @('image','inspect',$image)
if($img.RepoDigests -cnotcontains $image){throw 'Pinned gateway image unavailable.'}
$imageId=$img.Id
Remove-Variable img
$expectedHealth=@'
worker_processes 1;
pid /tmp/nginx.pid;
error_log /dev/stderr warn;
events { worker_connections 128; }
http {
  access_log off;
  client_body_temp_path /tmp/client_body;
  proxy_temp_path /tmp/proxy;
  fastcgi_temp_path /tmp/fastcgi;
  uwsgi_temp_path /tmp/uwsgi;
  scgi_temp_path /tmp/scgi;
  server_tokens off;
  default_type text/plain;
  server {
    listen 8080 default_server;
    server_name _;
    if ($http_host != "127.0.0.1:8785") { return 403; }
    if ($request_method !~ ^(GET|HEAD)$) { return 405; }
    add_header Cache-Control "no-store" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Content-Security-Policy "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" always;
    proxy_connect_timeout 3s;
    proxy_read_timeout 5s;
    proxy_pass_request_headers off;
    proxy_pass_request_body off;
    proxy_set_header Content-Length "";
    location = / {
      return 200 "ProfiProfit LOCAL STAGING - gateway diagnostics only\nAuth, REST, Storage and Realtime stay private.\nApplication routes are disabled.\n";
    }
    location = /health {
      return 200 "pp-full-staging-gateway\n";
    }
    location = /health/auth {
      proxy_pass http://auth:9999/health;
    }
    location = /health/storage {
      proxy_pass http://storage:5000/status;
    }
    location / { return 404; }
  }
}
'@
$expectedYaml=@'
services:
  gateway:
    image: __IMAGE__
    entrypoint: [nginx, -g, 'daemon off;', -c, /etc/nginx/pp-health.conf]
    user: '101:101'
    read_only: true
    cap_drop: [ALL]
    security_opt: ['no-new-privileges:true']
    tmpfs:
      - /tmp:rw,noexec,nosuid,size=16m,mode=1777
    networks: [private, loopback]
    ports:
      - '127.0.0.1:8785:8080'
    volumes:
      - ./gateway-health.conf:/etc/nginx/pp-health.conf:ro
networks:
  loopback:
    name: pp-full-staging-loopback
    driver: bridge
    driver_opts:
      com.docker.network.bridge.host_binding_ipv4: '127.0.0.1'
'@
$expectedYaml=$expectedYaml.Replace('__IMAGE__',$image)
if([IO.File]::ReadAllText($gatewayConfig) -cne $expectedHealth -or [IO.File]::ReadAllText($gatewayOverlay) -cne $expectedYaml){throw 'Original diagnostic gateway configuration differs.'}
$n=Inspect @('network','inspect',$front)
if($n.Labels.'com.docker.compose.project' -cne $project -or $n.Labels.'com.docker.compose.network' -cne 'loopback' -or $n.Driver -cne 'bridge' -or $n.Internal -eq $true){throw 'Unexpected gateway network.'}
foreach($peer in $n.Containers.PSObject.Properties.Value){if($peer.Name -cne $gateway){throw 'Unexpected gateway network peer.'}}
function Assert-Gateway($c,[bool]$app){
 $gn=@($c.NetworkSettings.Networks.PSObject.Properties.Name)
 if($c.Config.Labels.'com.docker.compose.project' -cne $project -or $c.Config.Labels.'com.docker.compose.service' -cne 'gateway' -or $c.Image -cne $imageId -or $gn.Count -ne 2 -or $gn -cnotcontains $network -or $gn -cnotcontains $front -or $c.HostConfig.Privileged -or $c.HostConfig.PublishAllPorts -or $c.HostConfig.ReadonlyRootfs -ne $true -or $c.Config.User -cne '101:101' -or $c.HostConfig.CapDrop -cnotcontains 'ALL'){throw 'Unexpected gateway container or privileges.'}
 $bindings=@($c.HostConfig.PortBindings.'8080/tcp')
 if(@($c.HostConfig.PortBindings.PSObject.Properties).Count -ne 1 -or $bindings.Count -ne 1 -or $bindings[0].HostIp -cne '127.0.0.1' -or $bindings[0].HostPort -cne '8785'){throw 'Gateway must be bound to loopback only.'}
 $mounts=@($c.Mounts | Where-Object {$_.Type -ne 'tmpfs'})
 $expected=@('/etc/nginx/pp-health.conf')
 if($app){$expected+=@('/etc/nginx/pp-site.conf','/srv/pp-site')}
 if($mounts.Count -ne $expected.Count -or @($mounts | Where-Object {$_.Type -cne 'bind' -or $_.RW -ne $false -or $_.Destination -cnotin $expected}).Count){throw 'Unexpected gateway mount.'}
}
$c=Inspect @('inspect','--type','container',$gateway)
Assert-Gateway $c $true
if(-not $c.State.Running){throw 'Editing gateway not running.'}
Remove-Variable c
$siteConfig=Join-Path $root 'gateway-site.conf'
$siteOverlay=Join-Path $root 'compose.site.yml'
$previousNginx=@'
worker_processes 1;
pid /tmp/nginx.pid;
error_log /dev/stderr warn;
events { worker_connections 128; }
http {
  include /etc/nginx/mime.types;
  default_type application/octet-stream;
  log_format pp_safe '$request_method $uri $status';
  access_log /dev/stdout pp_safe;
  client_body_temp_path /tmp/client_body;
  proxy_temp_path /tmp/proxy;
  fastcgi_temp_path /tmp/fastcgi;
  uwsgi_temp_path /tmp/uwsgi;
  scgi_temp_path /tmp/scgi;
  server_tokens off;
  server {
    listen 8080 default_server;
    server_name _;
    root /srv/pp-site;
    if ($http_host != "127.0.0.1:8785") { return 403; }
    if ($http_origin !~ ^(http://127\.0\.0\.1:8785)?$) { return 403; }
    add_header Cache-Control "no-store" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer" always;
    add_header Content-Security-Policy "default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob: data:; connect-src 'self'; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" always;
    proxy_connect_timeout 3s;
    proxy_read_timeout 15s;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-Proto http;
    proxy_hide_header Access-Control-Allow-Origin;
    proxy_hide_header Access-Control-Allow-Credentials;
    client_max_body_size 1m;
    location = /health { default_type text/plain; return 200 "pp-full-staging-app-preview\n"; }
    location = /health/auth { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://auth:9999/health; }
    location = /health/storage { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://storage:5000/status; }
    location = /auth/v1/token {
      if ($request_method != POST) { return 405; }
      if ($arg_grant_type !~ ^(password|refresh_token)$) { return 403; }
      proxy_pass http://auth:9999/token;
    }
    location = /auth/v1/user {
      if ($request_method != GET) { return 405; }
      proxy_pass http://auth:9999/user;
    }
    location = /auth/v1/logout {
      if ($request_method != POST) { return 405; }
      proxy_pass http://auth:9999/logout;
    }
    location = / {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files /index.html =404;
    }
    location ~ ^/(dashboard|calendar|students|materials|admin|system-health|settings)/?$ {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files /index.html =404;
    }
    location = /index.html { if ($request_method !~ ^(GET|HEAD)$) { return 405; } try_files $uri =404; }
    location = /404.html { if ($request_method !~ ^(GET|HEAD)$) { return 405; } try_files $uri =404; }
    location ~ ^/(legacy/(js|css|classroom-assets)/[A-Za-z0-9._-]+\.(js|css)|legacy/[^/]+\.(svg|png)|__stage/(tailwind|supabase)\.js)$ {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files $uri =404;
    }
    location = /rest/v1/students { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/students; }
    location = /rest/v1/lessons { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/lessons; }
    location = /rest/v1/payments { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/payments; }
    location = /rest/v1/groups { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/groups; }
    location = /rest/v1/lesson_members { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/lesson_members; }
    location = /rest/v1/teacher_appearance { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/teacher_appearance; }
    location = /rest/v1/profiles { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/profiles; }
    location = /rest/v1/material_sections { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/material_sections; }
    location = /rest/v1/teaching_lesson_plans { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/teaching_lesson_plans; }
    location = /rest/v1/teaching_lesson_versions { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/teaching_lesson_versions; }
    location = /rest/v1/lesson_feedback { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/lesson_feedback; }
    location = /rest/v1/calendar_live_notes { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/calendar_live_notes; }
    location = /rest/v1/homework_assignments { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/homework_assignments; }
    location = /rest/v1/vocabulary_sets { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/vocabulary_sets; }
    location = /rest/v1/filler_question_banks { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/filler_question_banks; }
    location = /rest/v1/rpc/get_platform_access_state { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_access_state; }
    location = /rest/v1/rpc/platform_admin_is_admin { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/platform_admin_is_admin; }
    location = /rest/v1/rpc/get_platform_admin_dashboard { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_dashboard; }
    location = /rest/v1/rpc/get_platform_admin_dashboard_v2 { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_dashboard_v2; }
    location = /rest/v1/rpc/get_platform_admin_directory_v1 { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_directory_v1; }
    location = /rest/v1/rpc/get_platform_system_health { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_system_health; }
    location = /rest/v1/rpc/get_lesson_feedback_eligible_ids { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_lesson_feedback_eligible_ids; }
    location = /rest/v1/rpc/get_lesson_feedback_material_title { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_lesson_feedback_material_title; }
    location / { return 404; }
  }
}
'@
$previousYaml=@'
services:
  gateway:
    entrypoint: [nginx, -g, 'daemon off;', -c, /etc/nginx/pp-site.conf]
    volumes:
      - ./gateway-site.conf:/etc/nginx/pp-site.conf:ro
      - ./site-prepared-f75a5a081f0a:/srv/pp-site:ro
'@
if([IO.File]::ReadAllText($siteConfig) -cne $previousNginx -or [IO.File]::ReadAllText($siteOverlay) -cne $previousYaml){throw 'Existing preview differs; no change.'}

$writeConfig=Join-Path $root 'gateway-edit.conf'
$writeOverlay=Join-Path $root 'compose.edit.yml'
$renameConfig=Join-Path $root 'gateway-edit-name.conf'
$renameOverlay=Join-Path $root 'compose.edit-name.yml'
$expectedEdit=@'
worker_processes 1;
pid /tmp/nginx.pid;
error_log /dev/stderr warn;
events { worker_connections 128; }
http {
  include /etc/nginx/mime.types;
  default_type application/octet-stream;
  log_format pp_safe '$request_method $uri $status';
  access_log /dev/stdout pp_safe;
  client_body_temp_path /tmp/client_body;
  proxy_temp_path /tmp/proxy;
  fastcgi_temp_path /tmp/fastcgi;
  uwsgi_temp_path /tmp/uwsgi;
  scgi_temp_path /tmp/scgi;
  server_tokens off;
  server {
    listen 8080 default_server;
    server_name _;
    root /srv/pp-site;
    if ($http_host != "127.0.0.1:8785") { return 403; }
    if ($http_origin !~ ^(http://127\.0\.0\.1:8785)?$) { return 403; }
    add_header Cache-Control "no-store" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer" always;
    add_header Content-Security-Policy "default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob: data:; connect-src 'self'; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" always;
    proxy_connect_timeout 3s;
    proxy_read_timeout 15s;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-Proto http;
    proxy_hide_header Access-Control-Allow-Origin;
    proxy_hide_header Access-Control-Allow-Credentials;
    client_max_body_size 1m;
    location = /health { default_type text/plain; return 200 "pp-full-staging-app-edit\n"; }
    location = /health/auth { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://auth:9999/health; }
    location = /health/storage { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://storage:5000/status; }
    location = /auth/v1/token {
      if ($request_method != POST) { return 405; }
      if ($arg_grant_type !~ ^(password|refresh_token)$) { return 403; }
      proxy_pass http://auth:9999/token;
    }
    location = /auth/v1/user {
      if ($request_method != GET) { return 405; }
      proxy_pass http://auth:9999/user;
    }
    location = /auth/v1/logout {
      if ($request_method != POST) { return 405; }
      proxy_pass http://auth:9999/logout;
    }
    location = / {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files /index.html =404;
    }
    location ~ ^/(dashboard|calendar|students|materials|admin|system-health|settings)/?$ {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files /index.html =404;
    }
    location = /index.html { if ($request_method !~ ^(GET|HEAD)$) { return 405; } try_files $uri =404; }
    location = /404.html { if ($request_method !~ ^(GET|HEAD)$) { return 405; } try_files $uri =404; }
    location ~ ^/(legacy/(js|css|classroom-assets)/[A-Za-z0-9._-]+\.(js|css)|legacy/[^/]+\.(svg|png)|__stage/(tailwind|supabase)\.js)$ {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files $uri =404;
    }
    location = /rest/v1/students { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/students; }
    location = /rest/v1/lessons { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/lessons; }
    location = /rest/v1/payments { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/payments; }
    location = /rest/v1/groups { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/groups; }
    location = /rest/v1/lesson_members { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/lesson_members; }
    location = /rest/v1/teacher_appearance { if ($request_method !~ ^(GET|HEAD|POST|PATCH)$) { return 405; } proxy_pass http://rest:3000/teacher_appearance; }
    location = /rest/v1/profiles { if ($request_method !~ ^(GET|HEAD|POST|PATCH)$) { return 405; } proxy_pass http://rest:3000/profiles; }
    location = /rest/v1/material_sections { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/material_sections; }
    location = /rest/v1/teaching_lesson_plans { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/teaching_lesson_plans; }
    location = /rest/v1/teaching_lesson_versions { if ($request_method !~ ^(GET|HEAD|POST)$) { return 405; } proxy_pass http://rest:3000/teaching_lesson_versions; }
    location = /rest/v1/lesson_feedback { if ($request_method !~ ^(GET|HEAD|POST|PATCH)$) { return 405; } proxy_pass http://rest:3000/lesson_feedback; }
    location = /rest/v1/calendar_live_notes { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/calendar_live_notes; }
    location = /rest/v1/homework_assignments { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/homework_assignments; }
    location = /rest/v1/vocabulary_sets { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/vocabulary_sets; }
    location = /rest/v1/filler_question_banks { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/filler_question_banks; }
    location = /rest/v1/rpc/get_platform_access_state { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_access_state; }
    location = /rest/v1/rpc/platform_admin_is_admin { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/platform_admin_is_admin; }
    location = /rest/v1/rpc/get_platform_admin_dashboard { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_dashboard; }
    location = /rest/v1/rpc/get_platform_admin_dashboard_v2 { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_dashboard_v2; }
    location = /rest/v1/rpc/get_platform_admin_directory_v1 { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_directory_v1; }
    location = /rest/v1/rpc/get_platform_system_health { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_system_health; }
    location = /rest/v1/rpc/get_lesson_feedback_eligible_ids { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_lesson_feedback_eligible_ids; }
    location = /rest/v1/rpc/get_lesson_feedback_material_title { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_lesson_feedback_material_title; }
    location = /rest/v1/teacher_material_numbers { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/teacher_material_numbers; }
    location / { return 404; }
  }
}
'@
$expectedEditYaml=@'
services:
  gateway:
    volumes:
      - ./gateway-edit.conf:/etc/nginx/pp-site.conf:ro
'@
$expectedRename=@'
worker_processes 1;
pid /tmp/nginx.pid;
error_log /dev/stderr warn;
events { worker_connections 128; }
http {
  include /etc/nginx/mime.types;
  default_type application/octet-stream;
  log_format pp_safe '$request_method $uri $status';
  access_log /dev/stdout pp_safe;
  client_body_temp_path /tmp/client_body;
  proxy_temp_path /tmp/proxy;
  fastcgi_temp_path /tmp/fastcgi;
  uwsgi_temp_path /tmp/uwsgi;
  scgi_temp_path /tmp/scgi;
  server_tokens off;
  server {
    listen 8080 default_server;
    server_name _;
    root /srv/pp-site;
    if ($http_host != "127.0.0.1:8785") { return 403; }
    if ($http_origin !~ ^(http://127\.0\.0\.1:8785)?$) { return 403; }
    add_header Cache-Control "no-store" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer" always;
    add_header Content-Security-Policy "default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob: data:; connect-src 'self'; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" always;
    proxy_connect_timeout 3s;
    proxy_read_timeout 15s;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-Proto http;
    proxy_hide_header Access-Control-Allow-Origin;
    proxy_hide_header Access-Control-Allow-Credentials;
    client_max_body_size 1m;
    location = /health { default_type text/plain; return 200 "pp-full-staging-app-edit-name\n"; }
    location = /health/auth { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://auth:9999/health; }
    location = /health/storage { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://storage:5000/status; }
    location = /auth/v1/token {
      if ($request_method != POST) { return 405; }
      if ($arg_grant_type !~ ^(password|refresh_token)$) { return 403; }
      proxy_pass http://auth:9999/token;
    }
    location = /auth/v1/user {
      if ($request_method != GET) { return 405; }
      proxy_pass http://auth:9999/user;
    }
    location = /auth/v1/logout {
      if ($request_method != POST) { return 405; }
      proxy_pass http://auth:9999/logout;
    }
    location = / {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files /index.html =404;
    }
    location ~ ^/(dashboard|calendar|students|materials|admin|system-health|settings)/?$ {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files /index.html =404;
    }
    location = /index.html { if ($request_method !~ ^(GET|HEAD)$) { return 405; } try_files $uri =404; }
    location = /404.html { if ($request_method !~ ^(GET|HEAD)$) { return 405; } try_files $uri =404; }
    location ~ ^/(legacy/(js|css|classroom-assets)/[A-Za-z0-9._-]+\.(js|css)|legacy/[^/]+\.(svg|png)|__stage/(tailwind|supabase)\.js)$ {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files $uri =404;
    }
    location = /rest/v1/students { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/students; }
    location = /rest/v1/lessons { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/lessons; }
    location = /rest/v1/payments { if ($request_method !~ ^(GET|HEAD|PATCH)$) { return 405; } proxy_pass http://rest:3000/payments; }
    location = /rest/v1/groups { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/groups; }
    location = /rest/v1/lesson_members { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/lesson_members; }
    location = /rest/v1/teacher_appearance { if ($request_method !~ ^(GET|HEAD|POST|PATCH)$) { return 405; } proxy_pass http://rest:3000/teacher_appearance; }
    location = /rest/v1/profiles { if ($request_method !~ ^(GET|HEAD|POST|PATCH)$) { return 405; } proxy_pass http://rest:3000/profiles; }
    location = /rest/v1/material_sections { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/material_sections; }
    location = /rest/v1/teaching_lesson_plans { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/teaching_lesson_plans; }
    location = /rest/v1/teaching_lesson_versions { if ($request_method !~ ^(GET|HEAD|POST)$) { return 405; } proxy_pass http://rest:3000/teaching_lesson_versions; }
    location = /rest/v1/lesson_feedback { if ($request_method !~ ^(GET|HEAD|POST|PATCH)$) { return 405; } proxy_pass http://rest:3000/lesson_feedback; }
    location = /rest/v1/calendar_live_notes { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/calendar_live_notes; }
    location = /rest/v1/homework_assignments { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/homework_assignments; }
    location = /rest/v1/vocabulary_sets { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/vocabulary_sets; }
    location = /rest/v1/filler_question_banks { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/filler_question_banks; }
    location = /rest/v1/rpc/get_platform_access_state { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_access_state; }
    location = /rest/v1/rpc/platform_admin_is_admin { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/platform_admin_is_admin; }
    location = /rest/v1/rpc/get_platform_admin_dashboard { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_dashboard; }
    location = /rest/v1/rpc/get_platform_admin_dashboard_v2 { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_dashboard_v2; }
    location = /rest/v1/rpc/get_platform_admin_directory_v1 { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_directory_v1; }
    location = /rest/v1/rpc/get_platform_system_health { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_system_health; }
    location = /rest/v1/rpc/get_lesson_feedback_eligible_ids { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_lesson_feedback_eligible_ids; }
    location = /rest/v1/rpc/get_lesson_feedback_material_title { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_lesson_feedback_material_title; }
    location = /rest/v1/teacher_material_numbers { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/teacher_material_numbers; }
    location / { return 404; }
  }
}
'@
$expectedRenameYaml=@'
services:
  gateway:
    volumes:
      - ./gateway-edit-name.conf:/etc/nginx/pp-site.conf:ro
'@
$studentRoutes=@'
    location = /rest/v1/rpc/issue_student_portal_token { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/issue_student_portal_token; }
    location = /rest/v1/rpc/get_secure_student_cabinet { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_secure_student_cabinet; }
    location = /rest/v1/rpc/get_secure_student_appearance { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_secure_student_appearance; }
    location = /rest/v1/rpc/save_secure_student_appearance { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/save_secure_student_appearance; }
    location = /rest/v1/rpc/get_secure_calendar_notes { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_secure_calendar_notes; }
    location = /rest/v1/rpc/get_secure_student_homework { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_secure_student_homework; }
    location = /rest/v1/rpc/get_secure_student_live_status { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_secure_student_live_status; }
'@
$expectedPortal=$expectedRename.Replace('    location / { return 404; }',($studentRoutes+[char]10+'    location / { return 404; }'))
$workspaceRoutes=(@(
 '    location = /rest/v1/rpc/get_secure_student_notebook { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_secure_student_notebook; }',
 '    location = /rest/v1/rpc/save_secure_student_notebook_entry { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/save_secure_student_notebook_entry; }',
 '    location = /rest/v1/rpc/get_secure_student_vocabulary { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_secure_student_vocabulary; }',
 '    location = /rest/v1/rpc/save_secure_student_vocabulary { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/save_secure_student_vocabulary; }',
 '    location = /rest/v1/rpc/add_secure_student_vocabulary_word { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/add_secure_student_vocabulary_word; }'
) -join [char]10)
$expectedWorkspace=$expectedPortal.Replace('    location / { return 404; }',($workspaceRoutes+[char]10+'    location / { return 404; }'))
$lessonRoutes=(@(
 '    location = /rest/v1/live_sessions { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/live_sessions; }',
 '    location = /rest/v1/rpc/open_calendar_live_session { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/open_calendar_live_session; }',
 '    location = /rest/v1/rpc/start_calendar_live_session { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/start_calendar_live_session; }',
 '    location = /rest/v1/rpc/change_calendar_live_material { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/change_calendar_live_material; }',
 '    location = /rest/v1/rpc/get_teacher_live_snapshot { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_teacher_live_snapshot; }',
 '    location = /rest/v1/rpc/get_teacher_calendar_session_notes { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_teacher_calendar_session_notes; }',
 '    location = /rest/v1/rpc/save_calendar_session_notes { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/save_calendar_session_notes; }',
 '    location = /rest/v1/rpc/get_secure_student_lesson_material { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_secure_student_lesson_material; }',
 '    location = /rest/v1/rpc/get_snapshot_progress_with_status { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_snapshot_progress_with_status; }',
 '    location = /rest/v1/rpc/save_snapshot_progress { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/save_snapshot_progress; }'
) -join [char]10)
$expectedLesson=$expectedWorkspace.Replace('    location / { return 404; }',($lessonRoutes+[char]10+'    location / { return 404; }'))
$revisionRoute='    location = /rest/v1/rpc/apply_active_lesson_revision { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/apply_active_lesson_revision; }'
$expectedRevision=$expectedLesson.Replace('    location / { return 404; }',($revisionRoute+[char]10+'    location / { return 404; }'))
$actualRename=[IO.File]::ReadAllText($renameConfig)
if([IO.File]::ReadAllText($writeConfig) -cne $expectedEdit -or [IO.File]::ReadAllText($writeOverlay) -cne $expectedEditYaml -or ($actualRename -cne $expectedRename -and $actualRename -cne $expectedPortal -and $actualRename -cne $expectedWorkspace -and $actualRename -cne $expectedLesson -and $actualRename -cne $expectedRevision) -or [IO.File]::ReadAllText($renameOverlay) -cne $expectedRenameYaml){throw 'Reviewed gateway rules differ. No switch.'}

$baselineName='site-prepared-f75a5a081f0a'
$baseline=Join-Path $root $baselineName
$activePage=& curl.exe --noproxy '*' --silent --max-time 5 http://127.0.0.1:8785/
if($LASTEXITCODE -ne 0){throw 'Current site unavailable. Start the existing staging services first.'}
$activeText=$activePage -join ''
$activeEntry=$null
if($activeText -notmatch 'LOCAL STAGING - f75a5a081f0a'){
 $found=@($catalog.entries | Where-Object {$activeText.Contains((StageMarker $_))})
 if($found.Count -ne 1){throw 'Unknown active version. Do not switch.'}
 $activeEntry=$found[0]
}
function Get-StageOverlay($entry){
 $folder=StageFolder $entry
 $file=Join-Path $root ('compose.'+$folder+'.yml')
 $content="services:" + [Environment]::NewLine + "  gateway:" + [Environment]::NewLine + "    volumes:" + [Environment]::NewLine + "      - ./$($folder):/srv/pp-site:ro"
 if(Test-Path -LiteralPath $file){
  if([IO.File]::ReadAllText($file) -cne $content){throw 'Prepared version overlay differs.'}
 }else{[IO.File]::WriteAllText($file,$content,[Text.Encoding]::ASCII)}
 return $file
}
if($null -ne $selected){
 Assert-ReviewFresh $selected
 $pr=Join-Path $root (StageFolder $selected)
 $m=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText((Join-Path $pr 'staging-manifest.json')))
 $expectedPaths=@($selected.files)+@('__stage/tailwind.js','__stage/supabase.js')
 if($m.pr -ne [int]$selected.pr -or $m.source_sha -cne $selected.head -or $m.base_sha -cne $selected.base -or $m.artifact_sha256 -cne $selected.digest -or $m.local_origin -cne 'http://127.0.0.1:8785' -or @($m.files).Count -ne $expectedPaths.Count){throw 'PR manifest mismatch.'}
 foreach($path in $expectedPaths){
  $row=@($m.files | Where-Object {$_.path -ceq $path})
  $target=Join-Path $pr ($path.Replace('/','\'))
  if($row.Count -ne 1 -or $row[0].sha256 -cnotmatch '^[0-9a-f]{64}$' -or (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant() -cne $row[0].sha256){throw 'PR local file integrity failed.'}
 }
 $site=$pr
}else{$site=$baseline}
$anonLines=@([IO.File]::ReadAllLines((Join-Path $root 'storage.env')) | Where-Object {$_ -cmatch '^PP_STAGE_STORAGE_ANON=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'})
if($anonLines.Count -ne 1){throw 'Local anonymous JWT unavailable.'}
$anon=$anonLines[0].Substring('PP_STAGE_STORAGE_ANON='.Length)
$cfg=[IO.File]::ReadAllText((Join-Path $site 'legacy\js\config.js'))
if($cfg -notmatch "const SUPABASE_URL = 'http://127\.0\.0\.1:8785';" -or -not $cfg.Contains("const SUPABASE_KEY = '$anon';") -or $cfg -match 'supabase\.co|sb_publishable_|github\.io'){throw 'Production config detected or local anonymous key mismatch.'}
foreach($file in @('index.html','404.html')){
 $html=[IO.File]::ReadAllText((Join-Path $site $file))
 if($html -notmatch 'LOCAL STAGING' -or $html -match '(?i)<script[^>]+src="https?://' -or $html -match '(?i)<link[^>]+href="https?://'){throw 'Unexpected HTML configuration.'}
}
$compose=@('compose','--project-name',$project,'--env-file',$envPath,'--env-file',$authEnv,'--env-file',(Join-Path $root 'storage.env'),'--env-file',(Join-Path $root 'realtime.env'),'-f',$base,'-f',$overlay,'-f',(Join-Path $root 'compose.rest.yml'),'-f',(Join-Path $root 'compose.storage.yml'),'-f',(Join-Path $root 'compose.realtime.yml'),'-f',$gatewayOverlay,'-f',$siteOverlay,'-f',$writeOverlay,'-f',$renameOverlay)
$previous=$compose
if($null -ne $activeEntry){$previous=$compose+@('-f',(Get-StageOverlay $activeEntry))}
$preview=$compose
if($null -ne $selected){$preview=$compose+@('-f',(Get-StageOverlay $selected))}
$configRaw=& docker @preview config --format json
if($LASTEXITCODE -ne 0){throw 'Preview compose configuration invalid.'}
$config=($configRaw -join [Environment]::NewLine) | ConvertFrom-Json
$a=$config.services.gateway
$ports=@($a.ports)
if(@($config.services.PSObject.Properties.Name).Count -ne 6 -or $a.image -cne $image -or @($a.networks.PSObject.Properties.Name).Count -ne 2 -or $a.networks.PSObject.Properties.Name -cnotcontains 'private' -or $a.networks.PSObject.Properties.Name -cnotcontains 'loopback' -or $ports.Count -ne 1 -or $ports[0].host_ip -cne '127.0.0.1' -or [string]$ports[0].published -cne '8785' -or [string]$ports[0].target -cne '8080' -or $config.networks.private.internal -ne $true -or $config.networks.private.name -cne $network -or $config.networks.loopback.name -cne $front -or $a.read_only -ne $true -or $a.user -cne '101:101' -or $a.cap_drop -cnotcontains 'ALL' -or @($a.volumes).Count -ne 3 -or @($a.volumes | Where-Object {$_.read_only -ne $true -or $_.type -cne 'bind' -or $_.target -cnotin @('/etc/nginx/pp-health.conf','/etc/nginx/pp-site.conf','/srv/pp-site')}).Count){throw 'Rendered preview safety check failed.'}
foreach($s in @('db','auth','rest','storage','realtime')){
 $service=$config.services.$s
 if(@($service.networks.PSObject.Properties.Name).Count -ne 1 -or $service.networks.PSObject.Properties.Name -cnotcontains 'private' -or ($null -ne $service.ports -and @($service.ports).Count -gt 0)){throw 'Backend service network changed.'}
}
$mount=@($a.volumes | Where-Object {$_.target -ceq '/srv/pp-site'})
if($mount.Count -ne 1 -or [IO.Path]::GetFullPath($mount[0].source) -cne [IO.Path]::GetFullPath($site)){throw 'Rendered site mount mismatch.'}
Remove-Variable configRaw,config,a,service


function HttpStatus([string]$route,[string]$method='GET'){
 $r=& curl.exe --noproxy '*' --silent --max-time 5 --output NUL --write-out '%{http_code}' --request $method ("http://127.0.0.1:8785"+$route)
 if($LASTEXITCODE -ne 0){return '000'}
 return [string]$r
}
$before=@{}
foreach($name in @($db,$auth,$rest,$storage,$realtime)){
 $c=Inspect @('inspect','--type','container',$name);$before[$name]=$c.Id
}
Remove-Variable c
$started=$false
try{
 $started=$true
 & docker @preview up -d --no-deps --force-recreate --pull never gateway
 if($LASTEXITCODE -ne 0){throw 'Website switch failed.'}
 $c=Inspect @('inspect','--type','container',$gateway);Assert-Gateway $c $true
 if(-not $c.State.Running){throw 'Gateway not running.'}
 Remove-Variable c
 $ok=$false
 for($i=0;$i -lt 15;$i++){
  if((HttpStatus '/health') -eq '200'){$ok=$true;break}
  Start-Sleep -Seconds 1
 }
 if(-not $ok){throw 'Gateway health failed.'}
 foreach($route in @('/','/materials','/admin','/system-health','/__stage/tailwind.js','/__stage/supabase.js','/legacy/js/config.js','/legacy/classroom-assets/classroom.js','/legacy/classroom-assets/classroom.css')){
  if((HttpStatus $route) -ne '200'){throw "Website route failed: $route"}
 }
 $page=& curl.exe --noproxy '*' --silent --max-time 5 http://127.0.0.1:8785/
 $marker=if($null -ne $selected){StageMarker $selected}else{'LOCAL STAGING - f75a5a081f0a'}
 if($LASTEXITCODE -ne 0 -or -not ($page -join '').Contains($marker)){throw 'Wrong website marker.'}
 $headers=& curl.exe --noproxy '*' --silent --max-time 5 -I http://127.0.0.1:8785/
 if(($headers -join ' ') -notmatch "Content-Security-Policy:.*connect-src 'self'"){throw 'Browser CSP header missing.'}
 foreach($route in @('/auth/v1/admin/users','/auth/v1/signup','/auth/v1/authorize','/storage/v1/object','/realtime/v1/websocket','/functions/v1/anything','/staging-manifest.json','/package-manifest.json')){
  if((HttpStatus $route) -ne '404'){throw "Unexpected open route: $route"}
 }
 if((HttpStatus '/rest/v1/payments' 'POST') -ne '405' -or (HttpStatus '/rest/v1/payments' 'DELETE') -ne '405'){throw 'Payment create/delete route not blocked.'}
 foreach($name in @($db,$auth,$rest,$storage,$realtime)){
  $c=Inspect @('inspect','--type','container',$name)
  if($c.Id -cne $before[$name] -or -not $c.State.Running){throw 'Backend changed during website switch.'}
 }
 Write-Output "PASS: active website $marker"
 Write-Output 'PASS: backend container IDs unchanged; CSP and blocked routes verified.'
 Write-Output 'No database migrations, no production deployment. Refresh browser with Ctrl+F5.'
}catch{
 if($started){
  Write-Output 'Switch failed; restoring previously active website.'
  & docker @previous up -d --no-deps --force-recreate --pull never gateway
  if($LASTEXITCODE -ne 0){Write-Output 'Rollback failed; stop and report.'}
 }
 throw
}

}

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$catalog=Read-Catalog $catalogPath
$form=New-Object Windows.Forms.Form
$form.Text='ProfiProfit | Local Staging'
$form.StartPosition='CenterScreen'
$form.ClientSize=New-Object Drawing.Size(590,340)
$form.MinimumSize=New-Object Drawing.Size(610,380)
$form.Font=New-Object Drawing.Font('Segoe UI',10)
$label=New-Object Windows.Forms.Label
$label.Text='Choose a reviewed website version. Local database stays unchanged.'
$label.SetBounds(14,14,560,26)
$label.Anchor='Top,Left,Right'
$form.Controls.Add($label)
$list=New-Object Windows.Forms.ListBox
$list.SetBounds(14,46,560,182)
$list.Anchor='Top,Bottom,Left,Right'
$list.HorizontalScrollbar=$true
$form.Controls.Add($list)
$status=New-Object Windows.Forms.Label
$status.SetBounds(14,236,560,42)
$status.Anchor='Bottom,Left,Right'
$status.Text='Docker Desktop and the existing staging services must be running.'
$form.Controls.Add($status)
$open=New-Object Windows.Forms.Button
$open.Text='Switch and open'
$open.SetBounds(388,288,186,34)
$open.Anchor='Bottom,Right'
$form.Controls.Add($open)
$import=New-Object Windows.Forms.Button
$import.Text='Import reviewed catalog'
$import.SetBounds(14,288,210,34)
$import.Anchor='Bottom,Left'
$form.Controls.Add($import)
$close=New-Object Windows.Forms.Button
$close.Text='Close'
$close.SetBounds(232,288,146,34)
$close.Anchor='Bottom,Right'
$form.Controls.Add($close)
$form.AcceptButton=$open
$form.CancelButton=$close
function Refresh-StageList{
 $list.Items.Clear()
 [void]$list.Items.Add('Baseline | f75a5a081f0a')
 foreach($e in @($script:catalog.entries)){
  $state=if(Test-Path -LiteralPath (Join-Path $root (StageFolder $e))){'prepared'}else{'package needed'}
  [void]$list.Items.Add(('#'+$e.pr+' | '+$e.title+' | '+$e.head.Substring(0,8)+' | '+$state))
 }
 $list.SelectedIndex=0
}
Refresh-StageList
$close.Add_Click({$form.Close()})
$import.Add_Click({
 try{
  $d=New-Object Windows.Forms.OpenFileDialog
  $d.Filter='Reviewed GitHub catalog (*.json)|*.json'
  $d.InitialDirectory=Join-Path $env:USERPROFILE 'Downloads'
  if($d.ShowDialog($form) -ne [Windows.Forms.DialogResult]::OK){return}
  $ok=[Windows.Forms.MessageBox]::Show($form,'Only import the catalog explicitly supplied by the reviewed GitHub workflow/assistant after checking PR identity and CI. Do not use a package manifest or an untrusted JSON file. Continue?','Catalog trust',[Windows.Forms.MessageBoxButtons]::YesNo,[Windows.Forms.MessageBoxIcon]::Warning)
  if($ok -ne [Windows.Forms.DialogResult]::Yes){return}
  $new=Read-Catalog $d.FileName
  $merged=@($script:catalog.entries)
  foreach($e in @($new.entries)){
   $same=@($merged | Where-Object {(StageFolder $_) -ceq (StageFolder $e)})
   if($same.Count -eq 1){
    if($same[0].digest -cne $e.digest -or $same[0].head -cne $e.head -or $same[0].base -cne $e.base -or ((@($same[0].files) -join '|') -cne (@($e.files) -join '|'))){throw 'Existing immutable snapshot cannot be replaced.'}
    if($same[0].status -cne 'accepted_snapshot'){$merged=@($merged | Where-Object {(StageFolder $_) -cne (StageFolder $e)})+@($e)}
   }else{Assert-ReviewFresh $e;$merged+=@($e)}
  }
  if($merged.Count -gt 50){throw 'Catalog exceeds 50 versions.'}
  $combined=@{schema=1;repository='ttsnmrz-cmd/tutor-finance';entries=$merged}
  $tmp=$catalogPath+'.tmp'
  [IO.File]::WriteAllText($tmp,($combined | ConvertTo-Json -Depth 6),(New-Object Text.UTF8Encoding($false)))
  $null=Read-Catalog $tmp
  [IO.File]::Replace($tmp,$catalogPath,($catalogPath+'.previous'))
  $script:catalog=Read-Catalog $catalogPath
  Refresh-StageList
  $status.Text='Reviewed catalog updated. Select a version.'
 }catch{[void][Windows.Forms.MessageBox]::Show($form,$_.Exception.Message,'Catalog not changed')}
})
$script:chosen=$null
$script:confirmed=$false
$open.Add_Click({
 try{
  if($list.SelectedIndex -lt 0){return}
  if($list.SelectedIndex -gt 0){
   $entry=@($script:catalog.entries)[$list.SelectedIndex-1]
   Assert-ReviewFresh $entry
   if(-not(Test-Path -LiteralPath (Join-Path $root (StageFolder $entry)))){
    $downloads=Join-Path $env:USERPROFILE 'Downloads'
    $archiveName='profiprofit-stage-pr'+[int]$entry.pr+'-'+$entry.head.Substring(0,12)
    $archive=$null
    if(Test-Path -LiteralPath $downloads -PathType Container){
     foreach($candidate in @(Get-ChildItem -LiteralPath $downloads -File -Filter ($archiveName+'*.zip') | Sort-Object LastWriteTime -Descending)){
      if((Get-FileHash -LiteralPath $candidate.FullName -Algorithm SHA256).Hash.ToLowerInvariant() -ceq $entry.digest){$archive=$candidate.FullName;break}
     }
    }
    if(-not $archive){
     $url='https://github.com/ttsnmrz-cmd/tutor-finance/actions/runs/'+$entry.run+'/artifacts/'+$entry.artifact
     $ok=[Windows.Forms.MessageBox]::Show($form,'Download the approved artifact in your signed-in GitHub browser, then select its ZIP. Open the download page?','Approved artifact',[Windows.Forms.MessageBoxButtons]::YesNoCancel)
     if($ok -eq [Windows.Forms.DialogResult]::Cancel){return}
     if($ok -eq [Windows.Forms.DialogResult]::Yes){Start-Process $url}
     $zipDialog=New-Object Windows.Forms.OpenFileDialog
     $zipDialog.Filter='GitHub artifact ZIP (*.zip)|*.zip'
     $zipDialog.InitialDirectory=$downloads
     if($zipDialog.ShowDialog($form) -ne [Windows.Forms.DialogResult]::OK){return}
     $archive=$zipDialog.FileName
    }
    Prepare-StagePackage $entry $archive
    Refresh-StageList
   }
   $script:chosen=$entry
  }
  $script:confirmed=$true
  $form.Close()
 }catch{[void][Windows.Forms.MessageBox]::Show($form,($_.Exception.Message+"`n"+$_.ScriptStackTrace),'Version not prepared')}
})
[void]$form.ShowDialog()
$form.Dispose()
if($script:confirmed){
 try{
  Switch-StageVersion $script:chosen $script:catalog
  Start-Process 'http://127.0.0.1:8785/'
 }catch{
  [void][Windows.Forms.MessageBox]::Show($_.Exception.Message,'Staging switch failed')
  throw
 }
}
