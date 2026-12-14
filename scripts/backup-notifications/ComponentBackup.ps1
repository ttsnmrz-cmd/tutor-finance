# A component only becomes eligible for packaging after verification.
function Expand-VerifiedDaily($Base,$DailyId,$Destination){
 $daily=Join-Path $Base $DailyId
 $receipt=Get-Content -LiteralPath "$daily/receipt.json" -Raw|ConvertFrom-Json
 $completion=Get-Content -LiteralPath "$daily/completion.json" -Raw|ConvertFrom-Json
 $tar=Get-Item -LiteralPath "$daily/$DailyId.tar"
 $when=[DateTimeOffset]::ParseExact($DailyId.Split('-')[1],"yyyyMMdd'T'HHmmss'Z'",[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::AssumeUniversal)
 $age=([DateTimeOffset]::UtcNow-$when).TotalHours
 if($age -lt 0 -or $age -gt 6 -or $receipt.id -cne $DailyId -or $receipt.status -cne 'verified' -or
    $completion.status -cne 'verified' -or $receipt.bytes -ne $tar.Length -or
    $receipt.sha256 -cne (Get-FileHash -LiteralPath $tar.FullName -Algorithm SHA256).Hash.ToLowerInvariant()){
  throw 'Daily receipt, age or digest mismatch'
 }
 $entries=@(& tar.exe -tf $tar.FullName)
 if($LASTEXITCODE -or !$entries.Count -or @($entries|Where-Object {$_ -notmatch '^\./[a-zA-Z0-9_./-]*$' -or $_ -match '\.\.'}).Count){throw 'Unexpected daily archive layout'}
 [void](New-Item -ItemType Directory -Path $Destination -ErrorAction Stop)
 & tar.exe -xf $tar.FullName -C $Destination
 if($LASTEXITCODE){throw 'Daily extraction failed'}
 $backupState.databaseSource=$DailyId
}
function Save-ComponentState {
 $script:backupState.updatedUtc=[DateTime]::UtcNow.ToString('o')
 $path=Join-Path $temp 'components.json'
 [IO.File]::WriteAllText("$path.new",($script:backupState|ConvertTo-Json -Depth 6))
 [IO.File]::Move("$path.new",$path,$true)
}
function Invoke-VerifiedComponent([string]$Name,[scriptblock]$Work,[int]$MaxAttempts=3){
 $entry=$script:backupState.components[$Name]
 if(!$entry -or $entry.status -ne 'pending'){throw 'Invalid backup component transition'}
 for($attempt=1;$attempt -le $MaxAttempts;$attempt++){
  $entry.status='running';$entry.attempts=$attempt
  Save-ComponentState
  Write-BackupStatus "$Name attempt $attempt of $MaxAttempts"
  $attemptRoot=Join-Path $temp ("attempt-{0}-{1}" -f $Name,$attempt)
  try{
   & $Work $attemptRoot | Out-Host
   $entry.status='verified';$entry.path=Split-Path $attemptRoot -Leaf
   Save-ComponentState
   Write-BackupStatus "$Name verified"
   return
  }catch{
   $reason=(Get-BackupSafeFailure $_).reason
   $entry.errors+=@([ordered]@{attempt=$attempt;reason=$reason;line=$_.InvocationInfo.ScriptLineNumber})
   $entry.status='failed';Save-ComponentState
   Write-BackupStatus "$Name failed ($reason) on attempt $attempt"
   if($reason -match '^missing-|wrong-project|host-key|certificate' -or $attempt -eq $MaxAttempts){break}
   Start-Sleep -Seconds (10*$attempt)
  }
 }
}
function Get-ComponentOutcome($Components){
 $names=@($Components.Keys)
 $good=@($names|Where-Object {$Components[$_].status -eq 'verified'})
 if(!$good.Count){return 'failed'}
 if($good.Count -ne $names.Count){return 'partial'}
 return 'verified'
}
function Initialize-WeeklyTools {
 Copy-Item -LiteralPath $tools -Destination $weekly -Recurse
 $extra=Join-Path $weekly 'Export-ApiExtra.ps1'
 $source=[IO.File]::ReadAllText($extra).Replace("`r",'')
 $start=$source.IndexOf("try{`n `$sql='SELECT")
 if($start -lt 0){throw 'Cannot safely exclude Vault from installed exporter'}
 $end=$source.IndexOf('$secrets=@(Read-EncryptedJson',$start+1)
 if($end -le $start){throw 'Cannot safely exclude Vault from installed exporter'}
 $source=$source.Remove($start,$end-$start)
 if($source -match 'decrypted_secrets|vault-decrypted|Export-VaultRecovery'){throw 'Unexpected Vault access in weekly exporter'}
 [IO.File]::WriteAllText($extra,$source)
 # Split the existing API phase in the per-run copy only. Preserve both validation paths.
 $file=Join-Path $weekly 'Backup-ProfiProfit-Full.ps1'
 $source=[IO.File]::ReadAllText($file)
 $mark='  $storage=[Net.Http.HttpClient]::new()'
 if($source.Split([string[]]@($mark),[StringSplitOptions]::None).Count -ne 2 -or !$source.Contains("ValidateSet('Api','ApiExtra'")){throw 'Unexpected Storage phase layout'}
 $source=$source.Replace("ValidateSet('Api','ApiExtra'","ValidateSet('Storage','Api','ApiExtra'").Replace($mark," }`n if(`$Phase-in@('Storage','All')){`n"+$mark)
 $parseErrors=$null
 $null=[Management.Automation.Language.Parser]::ParseInput($source,[ref]$null,[ref]$parseErrors)
 if($parseErrors.Count){throw 'Invalid exporter layout'}
 [IO.File]::WriteAllText($file,$source)
}
function Invoke-ProjectPhase([string]$Phase,[string]$Destination){
 Write-BackupStatus "Starting weekly phase: $Phase"
 & "$runtime/PowerShell/pwsh.exe" -NoProfile -File "$weekly/Backup-ProfiProfit-Full.ps1" -Phase $Phase -BackupRoot $Destination -SecureStore "$install/SecureStore" -PgBin "$runtime/Postgres/bin" -GitExecutable "$runtime/Git/cmd/git.exe" | ForEach-Object {
  if($_ -is [string] -and $_ -match 'Storage files processed: ([0-9]+/[0-9]+)'){Write-BackupStatus ('Storage files processed: '+$Matches[1])}
 }
 if($LASTEXITCODE){throw "Weekly phase failed: $Phase"}
 $report=@(Get-ChildItem -LiteralPath $Destination -Filter "REPORT-$Phase-*.json" -File)
 if($report.Count -ne 1){throw "Weekly report missing: $Phase"}
 $r=Get-Content -LiteralPath $report[0].FullName -Raw|ConvertFrom-Json
 $gaps=@($r.Gaps|Where-Object {$_})
 if($Phase -eq 'Api'){$gaps=@($gaps|Where-Object {$_ -cnotin $knownOptional})}
 $passed=switch($Phase){
  Storage {$null -ne $r.StorageObjectsExpected -and $r.StorageObjectsExpected -eq $r.StorageObjectsSaved -and $r.StorageUnchangedDuringBackup}
  Api {$null -ne $r.EdgeFunctionsExpected -and $r.EdgeFunctionsExpected -eq $r.EdgeFunctionsSaved -and $r.EdgeUnchangedDuringBackup -and [int]$r.ConfigExports -gt 0}
  ApiExtra {
   $codes=@{}
   foreach($endpoint in $r.ConfigurationStatuses){$codes[$endpoint.Name]=[int]$endpoint.HttpStatus}
   $r.EdgeSourceFunctions -eq $edgeExpected -and $codes['postgrest'] -eq 200 -and $codes['sso'] -eq 200 -and
   $codes['custom-hostname'] -in 200,400,404 -and $codes['vanity-subdomain'] -in 200,400,404 -and $codes['pgsodium'] -in 200,403
  }
  ConfigV2 {$r.ProjectConfigV2Exported}
  Git {$r.GitFsck -eq 'passed' -and $r.GitRefs -gt 0 -and $r.GitBranches -gt 0}
  Verify {$r.AuthenticatedArchives -gt 0}
 }
 if(!$passed -or $r.Failed -or $gaps.Count){throw "Weekly completeness check failed: $Phase"}
 return $r
}
