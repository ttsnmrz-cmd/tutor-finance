# Prepare a reviewed PR artifact on Windows; does not change gateway or database.
param([Parameter(Mandatory=$true)][string]$Digest,[string]$Archive)
$ErrorActionPreference='Stop'
$revision='ab79d348b7c980d6b480560d4eace2afda1a76f6'
$baseRevision='adc819ec8c7f4bbd71a4031ad4a6657c05fbb90f'
$root=Join-Path $env:LOCALAPPDATA 'ProfiProfit\FullStaging'
$baseline=Join-Path $root 'site-prepared-f75a5a081f0a'
$destination=Join-Path $root 'site-pr326-ab79d348b7c9'
if($Digest -cnotmatch '^(sha256:)?[0-9a-f]{64}$'){throw 'Expected verified artifact SHA256 digest.'}
$digestValue=$Digest.Replace('sha256:','')
if(-not $Archive){
  $Archive=Join-Path $env:USERPROFILE 'Downloads\profiprofit-stage-pr326-ab79d348b7c9.zip'
}
if(-not(Test-Path -LiteralPath $Archive -PathType Leaf)){throw 'Download the reviewed artifact ZIP into Downloads without extracting.'}
if((Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash.ToLowerInvariant() -cne $digestValue){throw 'Artifact archive digest mismatch. Nothing changed.'}
if(Test-Path -LiteralPath $destination){throw 'This immutable prepared PR version already exists. No overwrite.'}
$expected=@'
404.html
index.html
legacy/ProfiProfit-logo-dark.svg
legacy/ProfoProfit_logo svg.svg
legacy/ProfoProfit_logo.svg
legacy/classroom-assets/classroom.css
legacy/classroom-assets/classroom.js
legacy/css/classroom-redesign.css
legacy/css/design-system.css
legacy/css/landing-approved.css
legacy/css/style.css
legacy/favicon-contrast.svg
legacy/js/app.js
legacy/js/calendar-live-entry.js
legacy/js/calendar.js
legacy/js/config.js
legacy/js/content-skeleton.js
legacy/js/i18n.js
legacy/js/lesson-feedback.js
legacy/js/lessons.js
legacy/js/native-live-notes.js
legacy/js/native-materials.js
legacy/js/payment-creation.js
legacy/js/platform-access.js
legacy/js/platform-admin.js
legacy/js/sidebar-toggle.js
legacy/js/students.js
legacy/js/system-health.js
legacy/logo-dark.svg
legacy/logo-silver-light.svg
legacy/logo.png
'@ -split '\r?\n'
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
 if($package.pr -ne 326 -or $package.sha -cne $revision -or $package.base -cne $baseRevision -or @($package.files).Count -ne $expected.Count){throw 'Wrong PR artifact.'}
 foreach($path in $expected){
  $entry=@($entries | Where-Object {$_.FullName -ceq $path})
  $record=@($package.files | Where-Object {$_.path -ceq $path})
  if($entry.Count -ne 1 -or $record.Count -ne 1 -or $entry[0].Length -gt 20000000 -or $record[0].sha256 -cnotmatch '^[0-9a-f]{64}$'){throw 'Missing, duplicate or invalid package file.'}
  $target=Join-Path $temp ($path.Replace('/','\'))
  $null=New-Item -ItemType Directory -Path ([IO.Path]::GetDirectoryName($target)) -Force
  $inputStream=$entry[0].Open();$outputStream=[IO.File]::Create($target)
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
    $html=[regex]::Replace($html,'(?i)(<body\b[^>]*>)','$1<div style="position:fixed;bottom:0;left:0;z-index:2147483647;background:#A66B00;color:white;padding:3px 8px;font:12px sans-serif;pointer-events:none">LOCAL STAGING - PR #326 - ab79d348b7c9</div>',1)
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
 $meta=@{pr=326;source_sha=$revision;base_sha=$baseRevision;artifact_sha256=$digestValue;files=$files;state='prepared_not_served';local_origin='http://127.0.0.1:8785'}
 [IO.File]::WriteAllText((Join-Path $temp 'staging-manifest.json'),($meta | ConvertTo-Json -Depth 5),$utf8)
 Move-Item -LiteralPath $temp -Destination $destination
 Write-Output 'PASS: PR #326 package digest, 31 site files, rebuilt Classroom and local vendors verified.'
 Write-Output 'PASS: local-only config and staging banner prepared. Current site unchanged.'
 Write-Output "Prepared SHA: $revision"
}finally{
 if($zip){$zip.Dispose()}
 if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp -Recurse -Force}
}
