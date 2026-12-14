# Backup reliability (#370) — first slice, draft only

This candidate wrapper protects a child Windows backup runner from automatic idle sleep using a scoped OS SystemRequired power request. It does not request the display stay on, change the power plan or register a scheduled task. The request is released on normal or failed return; OS handle closure protects against stale requests on process termination. Explicit sleep, shutdown, lid actions, power loss, platform policy and Modern Standby behavior are not overridden or guaranteed. Validate on AC power.

The real production scripts are local, not yet available as maintained source in this branch. No live integration, deployment or Windows execution has been performed. Do not merge this draft into Pages without reviewing packaging/exclusions; no secrets, local config, DPAPI, backups, known-host files or private keys belong in the repository.

## Tests

Run with installed PowerShell 7 on Windows against the synthetic fixture:

```powershell
pwsh -NoProfile -File .\ops\backup\Test-BackupAwake.ps1
```

Manually check `powercfg /requests` during a longer synthetic run and after normal/failing exit, verify display can turn off, and test AC idle and cancellation. Do not test by interrupting a real backup. Confirm runner/child lifecycle and scheduler exit propagation before installation. PlanOnly passes through to the existing runner without a power request.

## Integration gate

Review the exact sanitized local sources for run-scheduled-backup.ps1, invoke-backup.ps1, send-package.ps1, notify-status.ps1, backup-through-ssh-relay.ps1, and relevant exporter scripts; keep settings/credentials off GitHub. Confirm current delivery is finished first. Use an isolated test folder/fixture; preserve schedules, locks, TLS/SSH verification and existing verified receipts. Next slices: preflight, safe failure diagnostics, resumable receipt-first transfer, measured progress, stable install and credential expiry metadata. No deployment until acceptance.
