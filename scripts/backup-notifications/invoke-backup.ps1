param(
 [Parameter(Mandatory)][ValidateSet('daily','weekly','rehearsal')][string]$Kind,
 [Parameter(Mandatory)][string]$Settings,
 [string]$ExistingArchive,
 [ValidatePattern('^daily-[0-9]{8}T[0-9]{6}Z-[a-f0-9]{12}$')][string]$VerifiedDailyId
)
$ErrorActionPreference='Stop'
. "$PSScriptRoot/BackupRuntime.ps1"
$config=Get-Content -LiteralPath $Settings -Raw|ConvertFrom-Json
$install=Join-Path $env:LOCALAPPDATA 'ProfiProfit Backup'
$tools=Join-Path $install 'Tools-20261126_232932'
$runtime=Join-Path $install 'Runtime-2026-11-26'
$release=Split-Path $PSScriptRoot
$backupBase=(Resolve-Path -LiteralPath $config.BackupBase).Path
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$mutex=[Threading.Mutex]::new($false,"Global\ProfiProfit-Automated-$sid")
$locked=$false
$stage='lock'
$temp=$null
$awake=$null
function Notify([string]$Status){
 if($Kind -ne 'rehearsal' -and $config.TelegramCredentialFile){
  $notificationId=if($id){$id}else{[guid]::NewGuid().ToString('N')}
  try{& "$PSScriptRoot/notify-status.ps1" -CredentialFile $config.TelegramCredentialFile -Kind $Kind -Status $Status -Stage $stage -EventId $notificationId;return $true}
  catch{Write-Warning 'Infrastructure Telegram delivery failed'}
 }
 return $false
}
try{
 try{$locked=$mutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$locked=$true}
 if(!$locked){throw 'Another backup is already running'}
 if(($Kind -eq 'rehearsal') -ne [bool]$ExistingArchive){throw 'Only rehearsals may use an existing archive'}
 if($VerifiedDailyId -and $Kind -ne 'weekly'){throw 'Only weekly assembly accepts a verified daily ID'}
 $awake=New-BackupAwakeGuard
 $id=$Kind+'-'+[DateTime]::UtcNow.ToString("yyyyMMdd'T'HHmmss'Z'")+'-'+[guid]::NewGuid().ToString('N').Substring(0,12)
 $managed=Join-Path $backupBase 'Automatic'
 [void][IO.Directory]::CreateDirectory($managed)
 $temp=Join-Path $managed $id
 [void][IO.Directory]::CreateDirectory($temp)
 $BackupStatusLog=Join-Path $temp 'SAFE-STATUS.log'
 $root=Join-Path $temp 'files'
 . "$PSScriptRoot/ComponentBackup.ps1"
 $script:backupState=[ordered]@{id=$id;status='running';components=[ordered]@{}}
 $names=if($Kind -eq 'weekly'){@('PostgreSQL','Git','Management','Storage')}else{@('PostgreSQL')}
 foreach($name in $names){$backupState.components[$name]=[ordered]@{status='pending';attempts=0;errors=@()}}
 Save-ComponentState
 $stage='dependency-preflight'
 Write-BackupStatus 'Checking shared backup dependencies'
 Test-BackupDependencies $config $Kind $install $runtime $tools Shared
 Write-BackupStatus 'Shared preflight passed'
 $stage='local-capacity'
 $drive=[IO.DriveInfo]::new([IO.Path]::GetPathRoot($backupBase))
 $budget=if($Kind -eq 'weekly'){2GB}else{512MB}
 if($drive.AvailableFreeSpace -lt 5GB+3*$budget){throw 'Insufficient local backup space'}
 if($drive.AvailableFreeSpace -lt $drive.TotalSize/5){Write-Warning 'Local disk is more than 80% full'}
 $stage='hetzner-preflight'
 Write-BackupStatus 'Checking Hetzner capacity'
 & "$PSScriptRoot/send-package.ps1" -ExpectedBytes $budget -IdentityFile $config.UploadKey -KnownHosts $config.KnownHosts -RelayIPv4 $config.RelayIPv4 | Out-Null
 $stage='database-and-isolated-restore'
 Write-BackupStatus 'Starting database export and isolated restore'
 $tries=if($Kind -eq 'rehearsal'){1}else{2}
 Invoke-VerifiedComponent PostgreSQL {
  param($dest)
 if($VerifiedDailyId){
  Expand-VerifiedDaily $managed $VerifiedDailyId $dest
  & "$runtime/PowerShell/pwsh.exe" -NoProfile -File "$release/verify-release-backup.ps1" -BackupRoot $dest | Out-Host
  if($LASTEXITCODE){throw 'Backup verification failed'}
 }elseif($Kind -eq 'rehearsal'){
  Copy-Item -LiteralPath (Resolve-Path -LiteralPath $ExistingArchive).Path -Destination $dest -Recurse
  & "$release/verify-release-backup.ps1" -BackupRoot $dest | Out-Host
 }else{
  $relay=@{RelayIPv4=$config.RelayIPv4;IdentityFile=$config.RelayKey;KnownHosts=$config.KnownHosts;RootCertificate=$config.RootCertificate}
  if([IO.Path]::GetFileName($config.RelayKey) -ne 'pp-relay'){throw 'Scheduled Direct tunnel requires its dedicated pp-relay key'}
  $listener=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0)
  try{$listener.Start();$localPort=$listener.LocalEndpoint.Port}finally{$listener.Stop()}
  & "$release/backup-through-ssh-relay.ps1" @relay -LocalPort $localPort -BackupRoot $dest | Out-Host
 }
 $db=Get-Content -LiteralPath "$dest/REPORT-PR49-RECOVERY.json" -Raw|ConvertFrom-Json
 if(!$db.IsolatedClusterStopped -or !$db.IsolatedClusterRemoved -or !$db.NativeVerified.PgRestoreParsedEntireCustomArchive -or $db.NativeVerified.CountMismatches -ne 0){throw 'Database verification did not pass'}
 if(@($db.IsolatedRestoreTables).Count -lt 8 -or @($db.IsolatedRestoreTables|Where-Object {!$_.CopyContentMatches}).Count){throw 'Incomplete isolated recovery'}

 } $tries
 if($backupState.components.PostgreSQL.status -eq 'verified'){
  $dbPath=Join-Path $temp $backupState.components.PostgreSQL.path
  if([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($dbPath)) -ne $temp -or (Test-Path -LiteralPath $root)){throw 'Invalid backup path'}
  [IO.Directory]::Move($dbPath,$root)
  $backupState.components.PostgreSQL.path='files'
  Save-ComponentState
 }
 if($Kind -eq 'weekly'){. "$PSScriptRoot/RunWeeklyComponents.ps1"}
 if((Get-ComponentOutcome $backupState.components) -ne 'verified'){throw 'Backup components incomplete'}
 $stage='package'
 Write-BackupStatus 'Packing encrypted archive'
 $archive=Join-Path $temp "$id.tar"
 $items=@(Get-ChildItem -LiteralPath $root -Recurse -Force)
 if($items | Where-Object {($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -or (!$_.PSIsContainer -and $_.Extension -notin '.ppbk','.json','.txt')}){throw 'Unexpected item in backup payload'}
 $bytes=($items|Where-Object {!$_.PSIsContainer}|Measure-Object Length -Sum).Sum
 if($drive.AvailableFreeSpace -lt 5GB+$bytes){throw 'Insufficient local space for package'}
 & tar.exe -cf $archive -C $root .
 if($LASTEXITCODE){throw 'Archive packing failed'}
 $stage='hetzner'
 Write-BackupStatus 'Starting Hetzner delivery'
 $receipt=& "$PSScriptRoot/send-package.ps1" -Package $archive -IdentityFile $config.UploadKey -KnownHosts $config.KnownHosts -RelayIPv4 $config.RelayIPv4
 $receipt|ConvertTo-Json|Set-Content -LiteralPath "$temp/receipt.json"
 Write-BackupStatus 'Hetzner receipt verified'
 $backupState.status='remote-verified'; Save-ComponentState
 $stage='telegram'
 $notified=Notify 'verified'
 @{status='verified';telegramConfirmed=$notified;utc=[DateTime]::UtcNow.ToString('o')}|ConvertTo-Json|Set-Content -LiteralPath "$temp/completion.json"
 $backupState.status='verified';Save-ComponentState
 "Backup verified locally and on Hetzner: $id"
}catch{
 $failure=Get-BackupSafeFailure $_
 Write-BackupStatus ("Failed at $stage : "+$failure.reason)
 $status='failed'
 if($backupState){
  $ok=@($backupState.components.Keys|Where-Object {$backupState.components[$_].status -eq 'verified'})
  if($ok.Count -and $stage -ne 'telegram'){$status='partial'}
  $backupState.status=$status
  $backupState.failureStage=$stage
  try{Save-ComponentState}catch{Write-Warning 'Cannot persist component summary'}
  if($status -eq 'partial'){
   $missing=@($backupState.components.Keys|Where-Object {$backupState.components[$_].status -ne 'verified'})
   $stage=($stage+'-local-ok-'+($ok -join '-')).ToLowerInvariant()
   if($missing.Count){$stage+='-incomplete-'+($missing -join '-').ToLowerInvariant()}
  }
 }
 if($temp){try{@{status=$status;stage=$stage;utc=[DateTime]::UtcNow.ToString('o');reason=$failure.reason;exceptionType=$failure.exceptionType;line=$failure.line}|ConvertTo-Json|Set-Content -LiteralPath "$temp/failure.json"}catch{Write-Warning 'Could not save safe failure report'}}
 $notificationStatus=$status
 if($stage -like 'hetzner*' -and $_.Exception.Message -eq 'Hetzner rejected the archive or returned an invalid receipt'){$notificationStatus='verification-failed'}
 $null=Notify $notificationStatus
 throw ("Backup failed at $stage : "+$failure.reason)
}finally{
 if($awake){$awake.Dispose()}
 if($locked){$mutex.ReleaseMutex()}
 $mutex.Dispose()
}
