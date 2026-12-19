# #416 · Daily request attribution and staging checkpoint

Base eb834463, issues [416](https://github.com/ttsnmrz-cmd/tutor-finance/issues/416),
[240](https://github.com/ttsnmrz-cmd/tutor-finance/issues/240) and [299](https://github.com/ttsnmrz-cmd/tutor-finance/issues/299).
The reported 1.9 million has no confirmed dashboard, interval, project scope or definition.
The [usage counter](https://supabase.com/docs/reference/api/v1-get-project-usage-request-count)
exposes a count without a selectable day or service breakdown. Preserve the earlier
usage prototype separately. Never infer monthly usage from this day.

## Read-only baseline · 18 December 2026, Europe/Warsaw

Gateway rows include 577 OPTIONS. Shares use 26,066 gateway rows. The two
completed live session intervals were merged before counting (143 minutes rounded).
Outside includes 00–06 local. This is a timing comparison across all users.
It cannot establish that a specific client was idle or attending a lesson.

| Gateway group | Day | Share | During | Outside | Night |
|---|---:|---:|---:|---:|---:|
| Classroom-related RPC | 20,853 | 80.0% | 20,409 | 444 | 0 |
| Homework RPC | 455 | 1.7% | 22 | 433 | 0 |
| Student cabinet RPC | 593 | 2.3% | 266 | 327 | 0 |
| Remaining RPC | 1,472 | 5.6% | 353 | 1,119 | 0 |
| REST excluding RPC | 2,266 | 8.7% | 268 | 1,998 | 360 |
| Other gateway | 427 | 1.6% | 54 | 373 | 0 |
| Total | 26,066 | 100% | 21,372 | 4,694 | 360 |

Group by RPC name matching platform_live_, pp384_, student_live_, snapshot_
or calendar_live_, then homework, then student_cabinet. Shared teacher and
student endpoints have no reliable screen attribution. Teacher activity and
teacher calendar notes account for 200 and 8 calls respectively. Remaining
gateway traffic includes Storage 215, Auth 199, Realtime HTTP 4 and other 9.
WebSocket frames, presence payloads and billing messages cannot be inferred here.

Separate function_edge_logs recorded 1,600 calls (178 during lessons, 360 at
night), including 1,438 reminder calls and 144 material images. All 360 nighttime
calls were reminders. Cron recorded 5,786 runs including four minute jobs,
24 registration checks and two daily jobs. Do not add these layers together.

## Next experiments in order

1. Measure event-driven invalidation with bounded reconciliation for
   pp384_read_transport (8,410). A 25% reduction would save about 2,100 requests
   on this workload. Verify concurrent edits, dropped events and reconnection
   with both roles before changing the 1.5 s fallback.
2. Measure redundant live resource and status refreshes (3,926 and 2,578).
   Eliminating a quarter would save about 1,626. Preserve current visibility
   gates and #491. The [previous comparison](https://github.com/ttsnmrz-cmd/tutor-finance/issues/416#issuecomment-7656376800)
   measured 40 to 20 resource HTTP calls with shared buffers unchanged at 25.
3. Profile dispatch and receive (2,734 and 2,711) by event class using synthetic
   clients. A 10% reduction would save about 545. Preserve delivery and ordering.
4. Reuse the reminder gate work. At most 1,438 reminder calls were present.
   The empty fraction is unknown. Do not repeat balance or registration changes.

These are sensitivity estimates. No new post-release window exists. Compare
the same weekdays, client counts, lesson minutes, OPTIONS policy and transport
flags, separately reporting requests per active minute and per idle hour.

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
