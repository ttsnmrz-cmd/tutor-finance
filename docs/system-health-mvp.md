# System Health MVP (#240)

In Platform Administration, open **System Health**. Refresh is explicit; opening the screen reuses a successful response for one minute. The view does not poll.

The draft SQL introduces one admin-checked read RPC. The RPC measures the current database size and sums Storage object metadata without fetching object bytes. If object sizes are incomplete, Storage size is unavailable. The private snapshot table stores at most one observation per predefined metric. Historical samples remain outside this table.

- Use verified organization usage observations for quota values and the actual UTC reset time. Usage byte values are decimal GB. The separate `fair_use.event_at` is the provider's deadline and has no billing reset.
- `rest_requests`, `realtime_requests`, and `errors_5xx` display verified aggregates when supplied. Message quota data is a separate observation. No new Management API scope or raw-log collector is required by this draft.
- `scripts/system-health-backups.py` reads the existing Hetzner verified receipts and archive sizes, with the same freshness rules as the existing monitor. It outputs timestamps only. Run it as the existing verifier account, and use the output as a snapshot source. No archive is downloaded or decrypted. The last verified restore remains a separate manually confirmed observation.
- Enter confirmed samples by the existing database operator into `system_health_private.observations`. Do not grant the monitor database access or expose the private schema through PostgREST. A production delivery mechanism for these aggregate observations needs separate approval. Until a sample exists, the corresponding UI row displays unavailable.
- A sample older than 48 hours is visibly stale. The database backup and full backup are overdue after 30 hours and eight days respectively when their observations are current. Backup Telegram notifications are owned by the existing monitor.

Apply the SQL only on an isolated Supabase for local review. Seed synthetic observations to exercise thresholds and both dates. Verify the admin reads, ordinary teachers and anonymous clients are denied, and private storage has no client grants. This draft installs no production job and does not change the existing backup monitor.

## Local visual review

Open `tests/system-health-demo.html` directly in Chrome or Edge from the worktree. No server or sign-in is required. The demo uses the production renderer with synthetic aggregates. RU/EN and theme toggles are in the demo toolbar. **Load quota snapshot (JSON)** replaces the demo quotas for the current page; try `tests/system-health-quotas.example.json`. Edit numerical values and confirmed timestamps in a copy of that data file, or select a different file. Invalid imports leave the previous snapshot in place. Reload the page to return to the initial sample. No server persistence, project secrets, or external requests are used.

## Minimal automatic collection boundary

The admin read RPC can measure database and Storage sizes on opening or explicit refresh with the existing admin permission. The existing Hetzner verifier account can run the read-only adapter for confirmed backup times and atomically replace a local aggregate JSON file; it already has access to receipts. The existing hourly monitor still owns Telegram. These two paths do not need a privileged credential or a new provider.

This draft deliberately has no automatic bridge from Hetzner into the application's private observation store. Keep that delivery manual unless an existing authorized server-side channel is demonstrated and approved. Organization quotas remain manual because access to a supported automated source has not been verified. API request counts require the documented analytics scope; leave them unavailable if no existing approved scoped credential can supply them. Do not scrape Studio or add a new Supabase login for this screen.
