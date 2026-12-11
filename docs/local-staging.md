# Local staging (#301) — phase 1 discovery and safety gates

Status: existing Classroom acceptance stack is not full-app staging. This PR adds an operator-side read-only inventory only, not a new working staging environment.

## Run on Windows

From a trusted checkout, open PowerShell and run:

```powershell
powershell.exe -NoProfile -File .\scripts\Inspect-LocalStaging.ps1
```

If Docker Desktop is off, the inventory fails without starting it. The script accepts only local Windows Docker Desktop named pipes and rejects environment overrides. It lists existing QA containers, tools and schema/RPC presence without printing credentials, data rows, connection strings or cron commands. The single SQL transaction is read-only and runs only inside the expected running Docker container with verified Compose labels. A missing object is a finding, not a request to apply migrations. Existing QA materials and test accounts remain untouched.

## Architecture / next gates

- Keep the existing switcher and `pp-snapshot-acceptance` stack intact. Verify the inventory and synthetic provenance before any reuse; prefer a distinct full-app Compose project, named volumes and loopback ports for incompatible schema.
- The production shell currently includes a production Supabase config, remote CDN scripts and Cloudflare Turnstile. A new stage must not serve that config as-is. Use an isolated copy with a local-only config and pinned local assets, a loopback gateway for Auth, REST, Storage and Realtime, strict connect CSP and network egress restrictions. Disable external login, signup/captcha, Telegram, payments/notification side effects, remote Edge Functions and all schedulers. Explicitly identify unsupported operations; never substitute fake success.
- Use only reviewed schema-only artifacts, not production row dumps or broad credentials. Verify roles, RLS, synthetic account creation, and feature compatibility; test adapters in the old notebook fixture are not proof of real production RPC parity. Do not blindly replay drafts or rollback migrations. Cron disabled by construction, no pg_net outbound calls.
- Launcher/selector must pin trusted same-repository PR/base/head, verify applicable CI at that exact revision, recheck after download; do not execute arbitrary PR build code without review and isolation. Separate app and schema lifecycle; preserve synthetic test data, rollback app version without restoring or deleting DB by default.
- Full-app acceptance requires actual login/logout, teacher/student navigation, media, Realtime where supported, cross-account denials, RU/EN and both themes, desktop/mobile, zero production traffic, Windows launcher/rollback on owner's laptop. No hosted deployment. Do not mark #301 complete on the strength of the inventory alone.

The local Supabase snapshot compose and startup script are in `classroom-app/tests/staging/`. Existing fixture tests may use minimal schemas or test-only wrappers; keep them separate from full-app acceptance.


## Owner preflight result — 2026-12-05

The updated Windows 5.1 inventory ran successfully. Docker Desktop uses the local desktop-linux context; the PostgreSQL 17.12, Auth, REST, Storage and Realtime images/containers already exist. Node, Git and pnpm were not available on the host PATH. The existing QA app is running on loopback 8784. The QA schema lacks payments, profiles and System Health observations; the reported students and lessons tables have RLS disabled, and cron.launch_active_jobs is on. This is a reduced test fixture, not a compatible full application schema. Cron setting alone does not establish that any jobs ran. Do not reuse its data, roles, volumes or network for full staging. Preserve it unchanged.

Decision: a separate pp-full-staging project, isolated volumes and network, cron disabled by construction, no host database port, reviewed schema-only source and synthetic identities. Reuse existing local image versions where possible. No host Node/Git installation required for the initial database phase; later build in an isolated container. Full-app acceptance remains pending.
