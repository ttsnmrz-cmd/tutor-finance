# #416 · Daily request attribution and staging checkpoint

Base eb834463, issues [416](https://github.com/ttsnmrz-cmd/tutor-finance/issues/416),
[240](https://github.com/ttsnmrz-cmd/tutor-finance/issues/240) and [299](https://github.com/ttsnmrz-cmd/tutor-finance/issues/299).
The reported 1.9 million has no confirmed dashboard, interval, project scope or definition.
The [usage counter](https://supabase.com/docs/reference/api/v1-get-project-usage-request-count)
exposes a count without a selectable day or service breakdown. Preserve the earlier
usage prototype separately. Never infer monthly usage from this day.

## Measurement protocol

Group gateway requests by service and RPC name, including OPTIONS. Compare
completed lesson windows with the rest of the same local day and report
nighttime separately. Keep functions, cron ticks and WebSocket messages
separate. Screen attribution requires additional evidence for shared routes.
Preserve existing optimizations and verify two-client synchronization before
changing refresh intervals. Compare equivalent periods before and after rollout.

## Staging procedure

Use the existing operator runner and an isolated matching project/database.
Deploy the updated UI first since older archive readers reject unknown keys.
Apply [the daily writer](../legacy/supabase/drafts/20261219_pp416_request_day.sql)
after the history and extra quota scripts, then apply [collector status](../legacy/supabase/drafts/20261219_pp416_collector_status.sql).
The admin history RPC returns the last attempt, last complete success and a bounded error code for each source.
The existing daily resource schedule only measures database and Storage sizes.
Backups use their event timestamps with a 30-hour database and eight-day full backup deadline.
Use only already approved operator access. The [Logs API](https://supabase.com/docs/reference/api/v1-get-project-logs)
requires analytics_logs_read. Keep SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF
in the runner environment and PostgreSQL settings in the existing operator service.
Verify both targets before enabling this daily UTC cron entry on staging.

```cron
30 2 * * * cd /path/to/checkout && bash -o pipefail -c 'node scripts/pp416-monitor.mjs | psql -X -v ON_ERROR_STOP=1'
```

One aggregate GET covers the previous UTC day. REST includes RPC and OPTIONS.
Realtime counts HTTP only. 5xx spans all gateway routes. A sample is timestamped
at 23:59:59.999 UTC. Missing fields or empty logs fail without writing a zero.
Complete fields cannot prove ingestion completeness. Check runner failures
and log query cost. Repeat on the same UTC day to correct late arrivals.
The existing daily cleanup and admin RPC provide 90-day retention and display.
Do not enable scheduling until direct API response format, access, cost and
the first two scheduled writes are verified in a supervised staging trial.
Disable the runner to stop collection. Keep the compatible reader for stored rows.

## Organization usage

Set SUPABASE_ORG_SLUG on the operator runner. Verify that the destination database
and project match and staging admins may view organization totals. The runner
checks the project slug, reads the [billing cycle](https://supabase.com/docs/reference/api/v2-get-organization-billing-subscription)
and queries seven [Alpha usage meters](https://supabase.com/docs/reference/api/v2-get-organization-usage-meter)
once a day. It needs project metadata, billing and usage read access in addition to Logs.
The eight values are cached and uncached egress, logs ingested and queried,
function invocations, Realtime messages and peak connections, and platform MAU.
Only complete hours of an hour-aligned current cycle are accepted. Allowances
require an unambiguous organization rate. Project disk and Storage GB-hours
cannot populate byte gauges. Fair Use and verified restores still require evidence.

The CLI returns nonzero on incomplete collection. Pipe its SQL through even on
failure so the status is saved alongside any successful samples. Missing measurements
stay unchanged. A runner outage or database failure cannot write a reason.
After 48 hours the panel flags the overdue collection. No automatic retries.
Do not install secrets in Pages. External collection remains pending operator access.

## Supabase Cron runner

The [database runner](../legacy/supabase/drafts/20261222_pp416_management_collector.sql)
uses the existing history and collector status. Use either this runner or the Node
runner, whichever is enabled in the target environment. The database runner reads
`pp416_management_read` from the target project's Vault. Grant the scoped PAT
read access to Logs, Usage analytics and Organization Billing and Invoices.
Keep the token within that project. Rotate it before its configured expiry.
Apply the [HTTP timeout follow-up](../legacy/supabase/drafts/20261222_pp416_management_http_timeout.sql)
after the runner. The pgsql-http setters apply the configured timeouts on fresh
Cron connections.

The operator installs the migration and runs the following once with confirmed
target identifiers before scheduling. Inspect the two status rows and timestamps
of the expected observations. The function limits each HTTP call to 12 seconds.
It stores bounded failure codes and retains previous observations when reads fail.
The [SQL test](../tests/sql/pp416-management-collector.sql) uses synthetic responses
in a rollback-only transaction. Check TLS and access rejection separately with
a dummy credential on staging.

```sql
SELECT system_health_private.collect_management('PROJECT_REF','ORGANIZATION_SLUG');
SELECT source,attempted_at,succeeded_at,error_code
FROM system_health_private.collector_status ORDER BY source;
```

After confirming access and approving daily operation, schedule one execution
each day at 02:30 UTC. Unscheduling this job leaves previous observations available.

```sql
SELECT cron.schedule('pp416-management-daily','30 2 * * *',
  $$SELECT system_health_private.collect_management('PROJECT_REF','ORGANIZATION_SLUG')$$);
```

The production request collector completed an authorized run and its daily
schedule is active. The billing and usage endpoints returned `403 Forbidden`
with the description `This endpoint is not available yet.` The status records
the usage failure independently and the previous quota observations remain
available. A new token alone does not establish access to those endpoints.

## Verified snapshot from the Usage dashboard

When the provider API is unavailable, an authorized database operator can record
the current cycle from the official Organization → Usage dashboard. Keep the
original screenshot internally. Use identical measurement and reset timestamps
across the snapshot with the dashboard timezone confirmed. Use decimal bytes
for byte meters and counts for count meters. Omit unknown metrics and use
`null` for unknown allowances. Only enter disk or Storage usage if the dashboard
shows a quantity compatible with that card.

Use the shape in [the example](../tests/system-health-quotas.example.json) with
fresh values and dates. Run `node scripts/system-health-usage-snapshot.mjs PATH`
to produce one SQL statement for review. The script does not connect to a
database. Verify the environment and execute through the existing operator path
after approval. The statement preserves newer samples, skips expired inputs
and lets the existing history trigger archive both snapshots. It leaves the
automated collector status unchanged. Verify the returned metric names and the
new dates in System Health.

Local checks use Node fixtures, [isolated SQL](../tests/sql/pp416-request-day.sql)
and the [browser fixture](../tests/system-health-browser.html).
The combined #584/#585 release adds the private request writer and collector status
to the existing production history. Keep the existing resource schedule. Do not
replay the original history installation or enable the external runner until its
credentials and live checks are confirmed. A monthly comparison is still pending.
