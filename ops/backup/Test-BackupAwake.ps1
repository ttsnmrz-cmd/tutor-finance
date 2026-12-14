# Windows / PowerShell 7 smoke test. Does not read real credentials or contact production.
$ErrorActionPreference = 'Stop'
if (-not $IsWindows -or $PSVersionTable.PSVersion.Major -lt 7) {
    throw 'Windows PowerShell 7 is required.'
}
$wrapper = Join-Path $PSScriptRoot 'Invoke-WithBackupAwake.ps1'
$pwsh = Join-Path $PSHOME 'pwsh.exe'
$temp = Join-Path ([IO.Path]::GetTempPath()) ('pp-awake-test-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($temp)
try {
    $runner = Join-Path $temp 'fake runner.ps1'
    $settings = Join-Path $temp 'fake settings.json'
    '{"fixture":true}' | Set-Content -LiteralPath $settings
    @'
param([string]$Kind,[string]$Settings,[switch]$PlanOnly)
if (!(Test-Path -LiteralPath $Settings -PathType Leaf)) { exit 91 }
if ($PlanOnly) { Write-Output 'fixture plan'; exit 0 }
if ($Kind -eq 'weekly') { exit 17 }
exit 0
'@ | Set-Content -LiteralPath $runner
    foreach ($case in @(
        @{ Kind = 'daily'; Expected = 0; Plan = $true },
        @{ Kind = 'daily'; Expected = 0; Plan = $false },
        @{ Kind = 'weekly'; Expected = 17; Plan = $false }
    )) {
        $argsForTest = @('-NoProfile','-File',$wrapper,'-Runner',$runner,'-Settings',$settings,'-Kind',$case.Kind)
        if ($case.Plan) { $argsForTest += '-PlanOnly' }
        $output = & $pwsh @argsForTest
        if ($LASTEXITCODE -ne $case.Expected) { throw 'Unexpected exit code from wrapper.' }
        $joined = $output -join [Environment]::NewLine
        if ($case.Plan) {
            if ($joined -notmatch 'fixture plan' -or $joined -match 'sleep guard acquired') { throw 'Plan-only failed.' }
        } elseif ($joined -notmatch 'sleep guard acquired' -or $joined -notmatch 'sleep guard released') {
            throw 'Power request lifecycle messages missing.'
        }
    }
    'PASS: plan-only, success and failure exit propagation.'
    'Manual acceptance still required: powercfg /requests during a longer synthetic run and after exit; test AC idle, display-off and cancellation.'
} finally {
    Remove-Item -LiteralPath $temp -Recurse -Force
}
