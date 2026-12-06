# Windows-only candidate wrapper. No changes to Task Scheduler or power plans.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Runner,
    [Parameter(Mandatory)][string]$Settings,
    [Parameter(Mandatory)][ValidateSet('daily','weekly')][string]$Kind,
    [string]$PowerShellExecutable = (Join-Path $PSHOME 'pwsh.exe'),
    [switch]$PlanOnly
)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows -or $PSVersionTable.PSVersion.Major -lt 7) {
    throw 'Run this wrapper with PowerShell 7 on Windows.'
}
foreach ($path in @($Runner,$Settings,$PowerShellExecutable)) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        throw 'Required backup runner, settings or PowerShell executable is missing.'
    }
}
$Runner = (Resolve-Path -LiteralPath $Runner).Path
$Settings = (Resolve-Path -LiteralPath $Settings).Path
$PowerShellExecutable = (Resolve-Path -LiteralPath $PowerShellExecutable).Path
$arguments = @('-NoProfile','-NonInteractive','-File',$Runner,'-Kind',$Kind,'-Settings',$Settings)
if ($PlanOnly) {
    & $PowerShellExecutable @arguments -PlanOnly
    exit $LASTEXITCODE
}

if (-not ('ProfiProfit.BackupPowerRequest' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace ProfiProfit {
    public sealed class BackupPowerRequest : IDisposable {
        // REASON_CONTEXT, including storage for the largest union member.
        [StructLayout(LayoutKind.Sequential)]
        private struct ReasonContext {
            public uint Version;
            public uint Flags;
            public IntPtr Reason;
            public uint ReservedResourceId;
            public uint ReservedStringCount;
            public IntPtr ReservedStrings;
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern SafeFileHandle PowerCreateRequest(ref ReasonContext context);
        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool PowerSetRequest(SafeFileHandle request, int type);
        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool PowerClearRequest(SafeFileHandle request, int type);

        private const int SystemRequired = 1;
        private SafeFileHandle handle;

        public BackupPowerRequest() {
            IntPtr reason = Marshal.StringToHGlobalUni("ProfiProfit backup in progress");
            try {
                var context = new ReasonContext { Version = 0, Flags = 1, Reason = reason };
                handle = PowerCreateRequest(ref context);
                if (handle == null || handle.IsInvalid) {
                    int error = Marshal.GetLastWin32Error();
                    if (handle != null) handle.Dispose();
                    throw new Win32Exception(error, "Could not create backup power request.");
                }
                if (!PowerSetRequest(handle, SystemRequired)) {
                    int error = Marshal.GetLastWin32Error();
                    handle.Dispose();
                    throw new Win32Exception(error, "Could not prevent automatic sleep.");
                }
            } finally { Marshal.FreeHGlobal(reason); }
        }

        public void Dispose() {
            var h = handle;
            handle = null;
            if (h == null || h.IsClosed) return;
            try { PowerClearRequest(h, SystemRequired); }
            finally { h.Dispose(); }
        }
    }
}
'@
}
$guard = $null
$exitCode = 1
try {
    # Fail before launching the backup if a power request cannot be acquired.
    $guard = [ProfiProfit.BackupPowerRequest]::new()
    Write-Host "[$([DateTime]::UtcNow.ToString('o'))] Automatic sleep guard acquired ($Kind)."
    & $PowerShellExecutable @arguments
    $exitCode = $LASTEXITCODE
} finally {
    if ($null -ne $guard) {
        $guard.Dispose()
        Write-Host "[$([DateTime]::UtcNow.ToString('o'))] Automatic sleep guard released."
    }
}
exit $exitCode
