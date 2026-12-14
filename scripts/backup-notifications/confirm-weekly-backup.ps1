param([Parameter(Mandatory)][string]$BackupDirectory)
$ErrorActionPreference='Stop'
$path=(Resolve-Path -LiteralPath $BackupDirectory).Path
$id=Split-Path $path -Leaf
if($id -cnotmatch '^weekly-[0-9]{8}T[0-9]{6}Z-[a-f0-9]{12}$'){throw 'Unexpected weekly backup directory'}
function Read-Report([string]$Directory,[string]$Pattern){
 $reports=@(Get-ChildItem -LiteralPath $Directory -File -Filter $Pattern)
 if($reports.Count -ne 1){throw "Expected one report for $Pattern"}
 Get-Content -LiteralPath $reports[0].FullName -Raw|ConvertFrom-Json
}
$files=Join-Path $path 'files'
$project=Join-Path $files 'project'
$receipt=Read-Report $path 'receipt.json'
$complete=Read-Report $path 'completion.json'
$db=Read-Report $files 'REPORT-Database-*.json'
$recovery=Read-Report $files 'REPORT-PR49-RECOVERY.json'
$api=Read-Report $project 'REPORT-Api-*.json'
$storage=if(Test-Path -LiteralPath "$project/REPORT-COMPONENTS.json"){Read-Report $project 'REPORT-Storage-*.json'}else{$api}
$extra=Read-Report $project 'REPORT-ApiExtra-*.json'
$config=Read-Report $project 'REPORT-ConfigV2-*.json'
$git=Read-Report $project 'REPORT-Git-*.json'
$verified=Read-Report $project 'REPORT-Verify-*.json'
$scope=Read-Report $project 'REPORT-AUTOMATION-SCOPE.json'
$package=Get-Item -LiteralPath (Join-Path $path "$id.tar")
$sha=(Get-FileHash -LiteralPath $package.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
if($complete.status -ne 'verified' -or $receipt.status -ne 'verified' -or
   $receipt.id -cne $id -or $receipt.sha256 -cne $sha -or $receipt.bytes -ne $package.Length){throw 'Archive or server receipt does not match'}
if(!$db.ProductionReadOnly -or !$db.DatabaseDumpSucceeded -or !$db.DatabaseSchemaSucceeded -or !$db.RolesExported -or
   $db.DatabaseTablesCounted -ne $db.DatabaseTables -or $db.DatabaseBinaryTables -ne $recovery.NativeVerified.BinaryTableFilesVerified -or
   $recovery.NativeVerified.CountMismatches -ne 0 -or !$recovery.IsolatedClusterRemoved -or
   @($recovery.IsolatedRestoreTables).Count -lt 8 -or @($recovery.IsolatedRestoreTables|Where-Object {!$_.CopyContentMatches}).Count){throw 'Database snapshot or isolated restore incomplete'}
if($null -eq $storage.StorageObjectsExpected -or $storage.StorageObjectsExpected -ne $storage.StorageObjectsSaved -or !$storage.StorageUnchangedDuringBackup -or
   $null -eq $api.EdgeFunctionsExpected -or $api.EdgeFunctionsExpected -ne $api.EdgeFunctionsSaved -or !$api.EdgeUnchangedDuringBackup -or
   $extra.EdgeSourceFunctions -ne $api.EdgeFunctionsExpected -or !$config.ProjectConfigV2Exported -or
   $git.GitFsck -ne 'passed' -or $git.GitBranches -lt 1 -or $verified.AuthenticatedArchives -lt 1 -or
   $scope.vaultValuesExported -ne $false -or
   @(Get-ChildItem -LiteralPath $files -Recurse -File | Where-Object {$_.Name -match 'vault.*(decrypt|recovery)'}).Count){throw 'Weekly component verification incomplete'}
[pscustomobject]@{
 Id=$id;SizeBytes=$package.Length;SHA256=$sha;RemoteVerifiedUtc=$receipt.verifiedUtc;TelegramConfirmed=[bool]$complete.telegramConfirmed
 Tables=$db.DatabaseTablesCounted;Rows=$db.DatabaseRows;RestoredTables=@($recovery.IsolatedRestoreTables).Count
 ForeignKeys=$recovery.ForeignKeysVerified;DatabaseCipherFiles=$recovery.ExportCipherHashesVerified
 GitBranches=$git.GitBranches;GitRefs=$git.GitRefs;GitCommits=$git.GitCommits
 StorageBuckets=$storage.StorageBuckets;StorageObjects=$storage.StorageObjectsSaved
 EdgeFunctions=$extra.EdgeSourceFunctions;ManagementConfigExports=$api.ConfigExports
 ConfigFallbacks=@($scope.configurationFallbacks);ProjectCipherFiles=$verified.AuthenticatedArchives
}
