# Prepare verified, local-only frontend files; never serve or execute them yet.
param([string]$Archive)
$ErrorActionPreference='Stop'
$revision='f75a5a081f0a5a6a0fb87ff8c3fdae6da8043f20'
$root=Join-Path $env:LOCALAPPDATA 'ProfiProfit\FullStaging'
if(-not(Test-Path -LiteralPath (Join-Path $root 'compose.gateway.yml'))){throw 'Local staging gateway configuration missing.'}
if(-not $Archive){
  $matches=@(Get-ChildItem -LiteralPath (Join-Path $env:USERPROFILE 'Downloads') -File -Filter 'tutor-finance-*.zip' | Where-Object {$_.Name -like "*$revision*"})
  if($matches.Count -ne 1){throw 'Download the exact pinned GitHub ZIP into Downloads, or pass its full path with -Archive. No other archive accepted.'}
  $Archive=$matches[0].FullName
}
if(-not(Test-Path -LiteralPath $Archive -PathType Leaf)){throw 'Archive does not exist.'}
$manifest=@'
572eba608f4b1d550f8331bf4e1c08aabaf0fc6f 86431 404.html
572eba608f4b1d550f8331bf4e1c08aabaf0fc6f 86431 index.html
ee578109d1063687375245da770f27fcac66dae2 9223 legacy/ProfiProfit-logo-dark.svg
e64865026233c68678a66c83f3b1190d3a616348 9223 legacy/ProfoProfit_logo svg.svg
d7f6f637ca6689752f4698aad68efd703bbbbe4f 20852 legacy/ProfoProfit_logo.svg
57bc6d5802a86034311257aabb74a7dd1c732422 346938 legacy/classroom-assets/classroom.css
2083e8319e5755ab4ee934e51148100f31802369 1075620 legacy/classroom-assets/classroom.js
e73796876a8d352634008eae9eb0b15d04823236 226420 legacy/css/classroom-redesign.css
e89550024d17dc20ebabf35c8166daee05f0009e 136398 legacy/css/design-system.css
b576153dd7692e0bf82179ddb46591a8101344d3 14053 legacy/css/landing-approved.css
eeb6abe8eded34701a5aeb5fde7779919eede952 24042 legacy/css/style.css
c0a61130f41d6ec00fc9a3733ad455dea295725e 9211 legacy/favicon-contrast.svg
1a3cec50e66bac7e2886f8d18d69530063bcf39f 191699 legacy/js/app.js
3c65a6d67dccb6b9c4731a07feb43002abbe6909 16966 legacy/js/calendar-live-entry.js
8829db70c957d0f5d496c67e64b319a15dd787d5 17174 legacy/js/calendar.js
a66764a6e3352302f0199ecb2be85c618c1b4730 1131 legacy/js/config.js
d14b36d21b4b661b0d7d4f20642cd90271aa0e7c 40880 legacy/js/i18n.js
28957af839b12a5553830186898ebaed97afcd33 14140 legacy/js/lesson-feedback.js
0038c49cfdc0f66223d798cb5a9ffcb8acc905f5 28427 legacy/js/lessons.js
e546774808fb925e5c16330ccd267a5b3b179a71 4472 legacy/js/native-live-notes.js
d4258b5f52c05c8a27aa482d09032ac5a0f8263f 6929 legacy/js/native-materials.js
c81fd4407ea63eea4fc7e6095132dadf59bc5197 13955 legacy/js/payment-creation.js
b9efd12a8500d5043bce1c44ef264d2e2a064b8f 8810 legacy/js/platform-access.js
dd779bf52f0d93f512696f7947c32333376de387 30769 legacy/js/platform-admin.js
d00a3c13e1edee8a6870e43d89322f5c64d55329 689 legacy/js/sidebar-toggle.js
8b10b4a66cbbe74287d3eb7e861e8e79a97a8468 73744 legacy/js/students.js
28080514dec47f268461a987e7cf581adf28fd45 30441 legacy/js/system-health.js
a0539ef374c241baca8055e475843ea8981e0c30 9885 legacy/logo-dark.svg
9a54c0ccdfbafdd138f70e367da99a918f0942dc 9863 legacy/logo-silver-light.svg
5c577621b126f16373764346471cbab3012b9797 43013 legacy/logo.png
'@
$rows=@($manifest -split '\r?\n' | ForEach-Object {
  if($_ -notmatch '^([0-9a-f]{40}) ([0-9]+) (.+)$'){throw 'Invalid embedded manifest.'}
  [pscustomobject]@{sha=$Matches[1];size=[long]$Matches[2];path=$Matches[3]}
})
$destination=Join-Path $root ('site-prepared-'+$revision.Substring(0,12))
if(Test-Path -LiteralPath $destination){throw 'Prepared snapshot already exists. No overwrite; use the existing verified copy or ask for review.'}
$temp=$destination+'.tmp-'+[guid]::NewGuid().ToString('N')
Add-Type -AssemblyName System.IO.Compression.FileSystem
$null=New-Item -ItemType Directory -Path $temp
$zip=$null
$sha1=[Security.Cryptography.SHA1]::Create()
try{
  $zip=[IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Archive).Path)
  foreach($row in $rows){
    $entries=@($zip.Entries | Where-Object {$_.FullName -ceq "tutor-finance-$revision/$($row.path)"})
    if($entries.Count -ne 1 -or $entries[0].Length -ne $row.size){throw "Archive entry missing or changed: $($row.path)"}
    $stream=$entries[0].Open()
    $ms=New-Object IO.MemoryStream
    try{$stream.CopyTo($ms);$bytes=$ms.ToArray()}finally{$stream.Dispose();$ms.Dispose()}
    $header=[Text.Encoding]::ASCII.GetBytes("blob $($bytes.Length)"+[char]0)
    $blob=New-Object byte[] ($header.Length+$bytes.Length)
    [Array]::Copy($header,0,$blob,0,$header.Length)
    [Array]::Copy($bytes,0,$blob,$header.Length,$bytes.Length)
    $actual=([BitConverter]::ToString($sha1.ComputeHash($blob))).Replace('-','').ToLowerInvariant()
    if($actual -cne $row.sha){throw "Git blob verification failed: $($row.path)"}
    $target=Join-Path $temp ($row.path.Replace('/','\'))
    $null=New-Item -ItemType Directory -Path ([IO.Path]::GetDirectoryName($target)) -Force
    [IO.File]::WriteAllBytes($target,$bytes)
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
    $html=[regex]::Replace($html,'(?i)(<body\b[^>]*>)','$1<div style="position:fixed;bottom:0;left:0;z-index:2147483647;background:#A66B00;color:white;padding:3px 8px;font:12px sans-serif;pointer-events:none">LOCAL STAGING - f75a5a081f0a</div>',1)
    if($html -match '(?i)<script[^>]+src="https?://' -or $html -match '(?i)<link[^>]+href="https?://'){throw 'Remote scripts/styles remain.'}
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
  $meta=@{source_sha=$revision;verified_source_files=$rows.Count;state='prepared_not_served';local_origin='http://127.0.0.1:8785';vendor_assets_pending=$true}
  [IO.File]::WriteAllText((Join-Path $temp 'staging-manifest.json'),($meta | ConvertTo-Json),$utf8)
  Move-Item -LiteralPath $temp -Destination $destination
  Write-Output "PASS: $($rows.Count) verified source files; local-only frontend copy prepared."
  Write-Output "Source: $revision"
  Write-Output "Folder: $destination"
  Write-Output 'Local vendor libraries and application gateway routes remain pending. No UI served; no backend changes.'
}finally{
  if($zip){$zip.Dispose()}
  $sha1.Dispose()
  if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp -Recurse -Force}
}
