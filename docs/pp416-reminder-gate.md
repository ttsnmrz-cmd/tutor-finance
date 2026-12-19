# #416 A1 — conservative gate for lesson reminders

Use the existing minute cadence and delivery handler. Gate only pending lessons in the handler’s date horizon. For UTC aliases and modern Europe/Minsk on 2020–2030 dates, look for the existing inclusive 59–60 or 9–10 minute windows expanded forward by the validated maximum SQL-to-Edge start delay. The staging extension to [#450](https://github.com/ttsnmrz-cmd/tutor-finance/pull/450) tests both UTC+1 and UTC+2 all year for Europe/Warsaw and Europe/Berlin. This can admit extra calls. Other zones, malformed time, SQL errors or an absent/unvalidated bound use the legacy path. The default bound is NULL. Nothing attempts to resolve recipient preferences or dedup in SQL.

## Before / after, local shadow

A synthetic one-hour sample with one lesson and a 120 s modelled delay bound yielded 60 legacy ticks → 6 possible Edge calls, and at least 60 → 6 initial REST reads in the model. The exact REST count inside each Edge run depends on recipients; these are initial-read estimates. 4 legacy due ticks and 0 misses. Another matrix verified ten classes including malformed inputs, DST gap/fold, UTC day boundary and fallback time, with 8 delay samples per checked timestamp. No external calls. Local gate p95 was 2.12 ms including PGlite round trip. This is a fixture result, not live Edge/REST telemetry.

## Acceptance and timing envelope

Fail open for unsupported inputs and SQL errors. No changes to the minute cron interval, the existing handler, payloads, dedup, recipient resolution or retry. Before enabling, prove the bound used in the test covers actual dispatch-to-handler start time on isolated staging, including queues, cold start and reconnect. If the bound cannot be established or traffic exceeds it, use `legacy` (or omit the delay bound). Timing preservation is conditional on that bound; an unbounded outage cannot be solved by this preflight. Shadow must show zero false negatives against the existing handler on the exact staging source/schema and cover retries, restart, multiple time zones/DST, reschedules and clocks around both minute intervals. Compare Edge/REST counts, SQL p95 and delivery timing at representative volume. Include tests with mixed zones to show conservative over-inclusion. Do not enable with missing observations or any missed due event.

## Boundary and activation

This candidate targets eb834463 and incorporates commit 73045138. Install one version of the draft on an isolated fixture. Original base app SHA: `a125ff22d55789237c83b48b613cc5d16d481625`. Local tests use PGlite 0.5.16, a fresh in-memory PostgreSQL database per test, and the minimal input schema pinned in each fixture. No external network or real Telegram. The shared Google Calendar staging instance is reserved. The drafts install only private, invoker-rights functions. They do not update a schedule, deploy an Edge function, or enable a worker.

1. On a separately approved isolated staging instance, record the app SHA, schema revision, job ID, owner, cadence and job command. Store the command in the restricted environment only. It can contain credentials. Verify the invoker can read the predicate tables, and that public/application roles cannot call the wrapper.
2. Apply the draft SQL in that isolated instance. Run the wrapper in `shadow` against a synthetic clock or fixtures with Telegram stubbed. Shadow returns the gate decision and executes zero dispatches. Compare it with the legacy predicate and count would-call decisions and missed work. Next exercise `enabled` with a loopback dispatch spy and verify job text, role, search path, HTTP status, REST requests and end-to-end delay. Keep logs limited to counters.
3. After the staging checks and separate approval, a rollout may wrap the exact existing trusted job command in the owner-only dispatcher in `enabled` mode while keeping the same schedule. Verify that a single legacy statement executes with the original caller context. Do not copy the job command to GitHub. `legacy` bypasses the predicate. A predicate failure falls back to one legacy call. A dispatch failure is not caught or retried by the wrapper; the existing schedule and delivery workflow retain retry responsibility.

## Rollback

Switch the wrapper to `legacy` or restore the captured original job command and verify the next tick. Preserve pending registrations, deduplication receipts and existing schedules. Do not run original and wrapped jobs in parallel. Keep the helper installed until there is no reference to it. No rollback operation is executed by these files.
