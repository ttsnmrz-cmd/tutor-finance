# #416 A3 — gate for platform registrations

Before executing the current hourly `notify-platform-registrations` command, test for an unacknowledged row in the existing `platform_registration_events` table. Leave the capture trigger, 20-item page, notification payload, cadence and handler unchanged.

## Before / after, local synthetic tests

| Scenario | Legacy Edge → gated Edge | Legacy REST → gated REST | Outcome |
| --- | --- | --- | --- |
| 24 empty due ticks | 24 → 0 | 24 → 0 | Zero dispatches with gate |
| 45 events, failed first send, five ticks | 5 → 4 | 50 → 49 | 45 acknowledgements, follow-up batches 20/20/5, zero missed or repeated acknowledged entries |

Edge calls are locally simulated. REST counts come from the existing handler with a mocked Supabase client. The empty test measured 37.6 ms over 24 local PGlite round trips (≈1.57 ms per dispatch, including test overhead). The synthetic Telegram failure is retried by the next tick. Removing the probe table demonstrated fail-open and the test checks `anon` denial.

## Acceptance

Empty queue produces zero Edge calls. A 45+ backlog drains under the same batch limit/time budget. Restart between ticks, Telegram failure, transient database failure and an event appended during a tick retain eventual delivery on subsequent ticks. Same acknowledged event must not be resent. Measure at least 24 scheduled ticks plus one busy burst on isolated staging. Existing ambiguity remains if Telegram accepts a send and the acknowledgement write fails, or if two legacy workers overlap. Do not claim exactly-once. Verify no overlap and document handling of ambiguous acknowledgement before enabling.

## Boundary and activation

Base app SHA: `a125ff22d55789237c83b48b613cc5d16d481625`. Local tests use PGlite 0.5.16, a fresh in-memory PostgreSQL database per test, and the minimal input schema pinned in each fixture. No external network or real Telegram. The shared Google Calendar staging instance is reserved. The drafts install only private, invoker-rights functions. They do not update a schedule, deploy an Edge function, or enable a worker.

1. On a separately approved isolated staging instance, record the app SHA, schema revision, job ID, owner, cadence and job command. Store the command in the restricted environment only. It can contain credentials. Verify the invoker can read the predicate tables, and that public/application roles cannot call the wrapper.
2. Apply the draft SQL in that isolated instance. Run the wrapper in `shadow` against a synthetic clock or fixtures with Telegram stubbed. Shadow returns the gate decision and executes zero dispatches. Compare it with the legacy predicate and count would-call decisions and missed work. Next exercise `enabled` with a loopback dispatch spy and verify job text, role, search path, HTTP status, REST requests and end-to-end delay. Keep logs limited to counters.
3. After the staging checks and separate approval, a rollout may wrap the exact existing trusted job command in the owner-only dispatcher in `enabled` mode while keeping the same schedule. Verify that a single legacy statement executes with the original caller context. Do not copy the job command to GitHub. `legacy` bypasses the predicate. A predicate failure falls back to one legacy call. A dispatch failure is not caught or retried by the wrapper; the existing schedule and delivery workflow retain retry responsibility.

## Rollback

Switch the wrapper to `legacy` or restore the captured original job command and verify the next tick. Preserve pending registrations, deduplication receipts and existing schedules. Do not run original and wrapped jobs in parallel. Keep the helper installed until there is no reference to it. No rollback operation is executed by these files.
