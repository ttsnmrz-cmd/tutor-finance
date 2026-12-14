param(
 [Parameter(Mandatory)][ValidateSet('daily','weekly')][string]$Kind,
 [Parameter(Mandatory)][string]$Settings,
 [switch]$PlanOnly
)
$ErrorActionPreference='Stop'
function Write-ScheduledBackupFailure([string]$Phase, [System.Management.Automation.ErrorRecord]$Record) {
 $line = '[{0}] kind={1} phase={2} exception={3}' -f
  [DateTime]::UtcNow.ToString('o', [Globalization.CultureInfo]::InvariantCulture),
  $Kind, $Phase, $Record.Exception.GetType().Name
 [Console]::Error.WriteLine($line)
 try {
  if ([string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) { return }
  $directory = Join-Path $env:LOCALAPPDATA 'ProfiProfit Backup'
  [void][IO.Directory]::CreateDirectory($directory)
  Add-Content -LiteralPath (Join-Path $directory 'ScheduleStartup.log') -Value $line -Encoding utf8 -ErrorAction Stop
 } catch {
  [Console]::Error.WriteLine('Could not write backup startup log.')
 }
}

$startupPhase = 'load-runtime'
try {
 . "$PSScriptRoot/BackupRuntime.ps1"
 $startupPhase = 'read-settings'
 $jsonOptions = @{}
 if ((Get-Command ConvertFrom-Json).Parameters.ContainsKey('DateKind')) { $jsonOptions.DateKind = 'String' }
 $config = Get-Content -LiteralPath $Settings -Raw | ConvertFrom-Json @jsonOptions
 $startupPhase = 'activation-date'
 $activationUtc = ConvertTo-BackupActivationUtc $config.ScheduleStartUtc
 $startupPhase = 'compute-schedule'
 $zone=[TimeZoneInfo]::FindSystemTimeZoneById('Belarus Standard Time')
 $now=[TimeZoneInfo]::ConvertTime([DateTimeOffset]::UtcNow,$zone)
 $due=$now.Date.AddHours($(if($Kind -eq 'weekly'){4}else{21}))
 while($due -gt $now.DateTime -or (($due.DayOfWeek -eq 'Sunday') -ne ($Kind -eq 'weekly'))){$due=$due.AddDays(-1)}
 $dueUtc=[TimeZoneInfo]::ConvertTimeToUtc($due,$zone)
 $managed=Join-Path $config.BackupBase 'Automatic'
} catch {
 Write-ScheduledBackupFailure $startupPhase $_
 throw "Backup startup failed at $startupPhase."
}

function Test-Due{
 if($dueUtc -lt $activationUtc){return $false}
 foreach($folder in Get-ChildItem -LiteralPath $managed -Directory -Filter "$Kind-*" -ErrorAction SilentlyContinue){
  if($folder.Name -cnotmatch "^${Kind}-([0-9]{8}T[0-9]{6}Z)-[a-f0-9]{12}$"){continue}
  $started=[DateTimeOffset]::ParseExact($Matches[1],"yyyyMMdd'T'HHmmss'Z'",[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::AssumeUniversal)
  if($started.UtcDateTime -lt $dueUtc){continue}
  try{
   $receipt=Get-Content -LiteralPath (Join-Path $folder.FullName 'receipt.json') -Raw|ConvertFrom-Json
   $completion=Get-Content -LiteralPath (Join-Path $folder.FullName 'completion.json') -Raw|ConvertFrom-Json
   if($receipt.status -ceq 'verified' -and $receipt.id -ceq $folder.Name -and
      (Test-Path -LiteralPath (Join-Path $folder.FullName ($folder.Name+'.tar')) -PathType Leaf)){return $false}
  }catch{continue}
 }
 return $true
}
if($PlanOnly){[pscustomobject]@{Kind=$Kind;DueMinsk=$due;ShouldRun=(Test-Due)};return}
$mutex=$null
$locked=$false
$awake=$null
$startupPhase='execution-lock'
try{
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
 $mutex=[Threading.Mutex]::new($false,"Global\ProfiProfit-Scheduled-$sid")
 try{$locked=$mutex.WaitOne([TimeSpan]::FromHours(2))}catch [Threading.AbandonedMutexException]{$locked=$true}
 if(!$locked){throw 'Timed out waiting for the other backup job'}
 $startupPhase='due-check'
 if(!(Test-Due)){Write-BackupStatus 'No backup due';return}
 $startupPhase='windows-preflight'
 $awake=New-BackupAwakeGuard
 Write-BackupStatus 'Automatic sleep guard acquired'
 Write-BackupStatus 'Checking VPN and Hetzner readiness'
 $ready=$false
 for($attempt=1;$attempt -le 12;$attempt++){
  $vpn=Get-NetAdapter -Name 'SurfsharkWireGuard' -ErrorAction SilentlyContinue
  $route=Find-NetRoute -RemoteIPAddress $config.RelayIPv4 -ErrorAction SilentlyContinue |
   Where-Object {$_.CimClass.CimClassName -eq 'MSFT_NetRoute'} | Select-Object -First 1
  if($vpn.Status -eq 'Up' -and $route.InterfaceIndex -eq $vpn.InterfaceIndex){
   try{
    & "$PSScriptRoot/send-package.ps1" -ExpectedBytes 4096 -IdentityFile $config.UploadKey -KnownHosts $config.KnownHosts -RelayIPv4 $config.RelayIPv4 | Out-Null
    $ready=$true
    break
   }catch{Write-BackupStatus ("Relay preflight attempt $attempt failed; retrying if available")}
  }
  if($attempt -lt 12){Start-Sleep -Seconds 15}
 }
 if(!$ready){
  try{& "$PSScriptRoot/notify-status.ps1" -CredentialFile $config.TelegramCredentialFile -Kind $Kind -Status failed -Stage vpn-hetzner-readiness}catch{Write-Warning 'Infrastructure Telegram delivery failed'}
  throw 'Surfshark and Hetzner did not become ready'
 }
 $startupPhase=$null
 & "$PSScriptRoot/invoke-backup.ps1" -Kind $Kind -Settings $Settings
 try{
  @(& "$PSScriptRoot/retention-preview.ps1" -InventoryDirectory $managed) |
   ConvertTo-Json -AsArray | Set-Content -LiteralPath (Join-Path $managed 'retention-dry-run.json')
 }catch{Write-Warning 'Retention dry-run report could not be written'}
}catch{
 if($startupPhase){
  Write-ScheduledBackupFailure $startupPhase $_
  throw "Backup startup failed at $startupPhase."
 }
 throw
}finally{
 if($awake){$awake.Dispose();Write-BackupStatus 'Automatic sleep guard released'}
 if($locked){$mutex.ReleaseMutex()}
 if($mutex){$mutex.Dispose()}
}
