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
Apply [the draft](../legacy/supabase/drafts/20261219_pp416_request_day.sql)
after the extra quota script. No browser credential or new grant is required.
Use only already approved operator access. The [Logs API](https://supabase.com/docs/reference/api/v1-get-project-logs)
requires analytics_logs_read. Keep SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF
in the runner environment and PostgreSQL settings in the existing operator service.
Verify both targets before enabling this daily UTC cron entry on staging.

```cron
30 2 * * * cd /path/to/checkout && bash -o pipefail -c 'node scripts/pp416-daily.mjs | psql -X -v ON_ERROR_STOP=1'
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

Local checks use Node fixtures, [isolated SQL](../tests/sql/pp416-request-day.sql)
and the [browser fixture](../tests/system-health-browser.html). No production
write, deployed scheduler or verified monthly comparison is part of this checkpoint.
