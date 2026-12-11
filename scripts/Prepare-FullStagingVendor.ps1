# Download only version-pinned browser distributions; no npm install or execution.
$ErrorActionPreference='Stop'
$root=Join-Path $env:LOCALAPPDATA 'ProfiProfit\FullStaging'
$site=Join-Path $root 'site-prepared-f75a5a081f0a'
$manifestPath=Join-Path $site 'staging-manifest.json'
if(-not(Test-Path -LiteralPath $manifestPath -PathType Leaf)){throw 'Prepared frontend not found.'}
$m=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($manifestPath))
if($m.source_sha -cne 'f75a5a081f0a5a6a0fb87ff8c3fdae6da8043f20' -or $m.verified_source_files -ne 30 -or $m.state -cne 'prepared_not_served' -or $m.local_origin -cne 'http://127.0.0.1:8785'){throw 'Unexpected frontend manifest.'}
if(-not(Get-Command tar.exe -ErrorAction SilentlyContinue)){throw 'Windows tar.exe is required; no package installation attempted.'}
$vendor=Join-Path $site '__stage'
if(Test-Path -LiteralPath $vendor){throw 'Vendor directory already exists. No overwrite.'}
$temp=Join-Path $root ('vendor-download-'+[guid]::NewGuid().ToString('N'))
$null=New-Item -ItemType Directory -Path $temp
$stage=Join-Path $temp 'assets'
$null=New-Item -ItemType Directory -Path $stage
$packages=@(
 @{name='@tailwindcss/browser';version='4.3.5';metadata='https://registry.npmjs.org/@tailwindcss%2fbrowser/4.3.5';tarball='https://registry.npmjs.org/@tailwindcss/browser/-/browser-4.3.5.tgz';entry='package/dist/index.global.js';output='tailwind.js';integrity=''},
 @{name='@supabase/supabase-js';version='2.119.0';metadata='https://registry.npmjs.org/@supabase%2fsupabase-js/2.119.0';tarball='https://registry.npmjs.org/@supabase/supabase-js/-/supabase-js-2.119.0.tgz';entry='package/dist/umd/supabase.js';output='supabase.js';integrity='sha512-MKP49G6bJbPhvsZDegZ/IXS/ITApPgplDCF5+F65KZ5kIArS5Y90WFxwvWYALx2bsxdrSuHvkCiXHYr3dU8+sw=='}
)
[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
$records=@()
try{
 foreach($p in $packages){
  Write-Output ("Downloading "+$p.name+" "+$p.version+" from npm registry.")
  $meta=Invoke-RestMethod -Uri $p.metadata -Method Get -TimeoutSec 30 -MaximumRedirection 0
  if($meta.name -cne $p.name -or $meta.version -cne $p.version -or $meta.dist.tarball -cne $p.tarball -or $meta.dist.integrity -cnotmatch '^sha512-[A-Za-z0-9+/]+={0,2}$'){throw 'Unexpected package registry metadata.'}
  if($p.integrity -and $meta.dist.integrity -cne $p.integrity){throw 'Supabase package integrity differs from pinned repository lockfile.'}
  $tgz=Join-Path $temp ($p.output+'.tgz')
  Invoke-WebRequest -UseBasicParsing -Uri $p.tarball -OutFile $tgz -TimeoutSec 120 -MaximumRedirection 0
  $sha512=[Security.Cryptography.SHA512]::Create()
  $stream=[IO.File]::OpenRead($tgz)
  try{$actual='sha512-'+[Convert]::ToBase64String($sha512.ComputeHash($stream))}finally{$stream.Dispose();$sha512.Dispose()}
  if($actual -cne $meta.dist.integrity){throw 'Package integrity verification failed.'}
  $extract=Join-Path $temp ($p.output+'-extract')
  $null=New-Item -ItemType Directory -Path $extract
  & tar.exe -xzf $tgz -C $extract $p.entry
  if($LASTEXITCODE -ne 0){throw "Expected browser bundle absent: $($p.entry)"}
  $src=Join-Path $extract ($p.entry.Replace('/','\'))
  $item=Get-Item -LiteralPath $src
  if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.Length -lt 10000 -or $item.Length -gt 10000000){throw 'Unexpected browser bundle.'}
  $target=Join-Path $stage $p.output
  Copy-Item -LiteralPath $src -Destination $target
  $records+=@{package=$p.name;version=$p.version;archive_integrity=$actual;file=$p.output;sha256=(Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant()}
  Write-Output ("PASS: "+$p.output+" package integrity verified.")
 }
 $utf8=New-Object Text.UTF8Encoding($false)
 [IO.File]::WriteAllText((Join-Path $stage 'vendor-manifest.json'),($records | ConvertTo-Json -Depth 4),$utf8)
 Move-Item -LiteralPath $stage -Destination $vendor
 $m.vendor_assets_pending=$false
 [IO.File]::WriteAllText($manifestPath,($m | ConvertTo-Json -Depth 4),$utf8)
 Write-Output 'PASS: both browser libraries prepared locally; no CDN required at runtime.'
 Write-Output 'Gateway application routes remain disabled. No UI served; no backend changes.'
}finally{
 if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp -Recurse -Force}
}
